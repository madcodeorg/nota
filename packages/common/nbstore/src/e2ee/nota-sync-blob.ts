import {
  type BlobRecord,
  BlobStorageBase,
  type ListedBlobRecord,
  OverCapacityError,
  OverSizeError,
} from '../storage';
import {
  decryptBlob,
  decryptBlobKeyTag,
  deriveRemoteBlobId,
  encryptBlob,
  encryptBlobKeyTag,
  encryptedBlobSize,
} from './crypto';
import {
  NotaSyncConnection,
  type NotaSyncCredentials,
  NotaSyncHttpError,
} from './nota-sync';

export interface NotaSyncBlobStorageOptions {
  id: string;
  maxBlobBytes?: number;
  serverBaseUrl: string;
  accessToken?: string | null | (() => Promise<string> | string);
  workspaceKey?: Uint8Array | null;
  appVersion?: string;
  deviceName?: string;
  fetchImpl?: typeof fetch;
}

interface UploadUrlResponse {
  uploadUrl: string;
  remoteBlobId: string;
  expiresInSeconds: number;
}

interface DownloadUrlResponse {
  downloadUrl: string;
  sizeBytes: number;
  createdAt: string;
  expiresInSeconds: number;
}

interface ListBlobsResponse {
  blobs: Array<{
    remoteBlobId: string;
    encryptedKeyTag: string;
    sizeBytes: number;
    createdAt: string;
  }>;
}

function mapBlobQuotaError(error: unknown): never {
  if (error instanceof NotaSyncHttpError && error.status === 413) {
    if (error.code === 'FILE_TOO_LARGE') {
      throw new OverSizeError(null, error.message);
    }
    throw new OverCapacityError(error);
  }
  throw error;
}

/**
 * E2EE nbstore BlobStorage client backed by Nota's presigned S3 endpoints.
 * Blobs are encrypted in 4 MiB authenticated chunks locally before leaving the device,
 * and blob keys + MIME types are stored only as HMAC IDs + AEAD key tags.
 */
export class NotaSyncBlobStorage extends BlobStorageBase {
  static readonly identifier = 'nota-e2ee:blob';

  override readonly isReadonly = false;
  readonly connection: NotaSyncConnection;

  private readonly spaceId: string;
  private readonly fetchImpl: typeof fetch;
  private workspaceKey: Uint8Array | null;
  maxBlobBytes?: number;

  constructor(options: NotaSyncBlobStorageOptions) {
    super();
    this.spaceId = options.id;
    this.maxBlobBytes = options.maxBlobBytes;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.workspaceKey = options.workspaceKey
      ? options.workspaceKey.slice()
      : null;
    this.connection = new NotaSyncConnection({
      workspaceId: options.id,
      serverBaseUrl: options.serverBaseUrl,
      accessToken: options.accessToken,
      unlocked: Boolean(this.workspaceKey),
      appVersion: options.appVersion,
      deviceName: options.deviceName,
      enableWebSocket: false,
      fetchImpl: options.fetchImpl,
    });
  }

  setCredentials(creds: NotaSyncCredentials): void {
    this.maxBlobBytes = creds.maxBlobBytes;
    this.workspaceKey = creds.workspaceKey ? creds.workspaceKey.slice() : null;
    this.connection.setCredentialsState({
      serverBaseUrl: creds.serverBaseUrl,
      accessToken: creds.accessToken,
      unlocked: Boolean(this.workspaceKey),
    });
  }

  private requireWorkspaceKey(): Uint8Array {
    if (!this.workspaceKey) {
      throw new Error(
        'Nota Sync workspace is locked. Unlock your sync passphrase first.'
      );
    }
    return this.workspaceKey;
  }

  override async get(
    key: string,
    signal?: AbortSignal
  ): Promise<BlobRecord | null> {
    const workspaceKey = this.requireWorkspaceKey();
    const remoteBlobId = await deriveRemoteBlobId(
      workspaceKey,
      this.spaceId,
      key
    );
    const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/blobs/${encodeURIComponent(remoteBlobId)}/download-url`;

    let meta: DownloadUrlResponse;
    try {
      meta = await this.connection.requestJson<DownloadUrlResponse>(path, {
        signal,
      });
    } catch (error) {
      if (error instanceof NotaSyncHttpError && error.status === 404) {
        return null;
      }
      throw error;
    }

    const res = await this.fetchImpl(meta.downloadUrl, { signal });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Failed to download encrypted blob (${res.status}).`);
    }
    const encryptedBytes = new Uint8Array(await res.arrayBuffer());
    const decrypted = await decryptBlob(
      workspaceKey,
      this.spaceId,
      key,
      encryptedBytes
    );
    return {
      key,
      data: decrypted.data,
      mime: decrypted.mime,
      createdAt: meta.createdAt ? new Date(meta.createdAt) : undefined,
    };
  }

  override async set(blob: BlobRecord, signal?: AbortSignal): Promise<void> {
    const workspaceKey = this.requireWorkspaceKey();
    const mime = blob.mime || 'application/octet-stream';
    // The local copy is already saved. Avoid allocating a second, potentially
    // very large file when it cannot fit the signed-in account's upload limit.
    if (
      this.maxBlobBytes &&
      encryptedBlobSize(blob.data.byteLength, mime) > this.maxBlobBytes
    ) {
      throw new OverSizeError(
        null,
        'File exceeds the cloud limit after encryption.'
      );
    }
    const encrypted = await encryptBlob(
      workspaceKey,
      this.spaceId,
      blob.key,
      blob.data,
      { mime }
    );
    const remoteBlobId = await deriveRemoteBlobId(
      workspaceKey,
      this.spaceId,
      blob.key
    );
    const encryptedKeyTag = await encryptBlobKeyTag(
      workspaceKey,
      this.spaceId,
      JSON.stringify({
        k: blob.key,
        m: mime,
      })
    );

    const wsEncoded = encodeURIComponent(this.spaceId);
    let uploadInfo: UploadUrlResponse;
    try {
      uploadInfo = await this.connection.requestJson<UploadUrlResponse>(
        `/v1/workspaces/${wsEncoded}/blobs/upload-url`,
        {
          method: 'POST',
          signal,
          body: JSON.stringify({
            remoteBlobId,
            encryptedKeyTag,
            sizeBytes: encrypted.byteLength,
          }),
        }
      );
    } catch (error) {
      mapBlobQuotaError(error);
    }

    const putBody = new Blob([encrypted.slice().buffer], {
      type: 'application/octet-stream',
    });
    const putRes = await this.fetchImpl(uploadInfo.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: putBody,
      signal,
    });
    if (!putRes.ok) {
      throw new Error(
        `Failed to upload encrypted blob to object storage (${putRes.status}).`
      );
    }

    try {
      await this.connection.requestJson(
        `/v1/workspaces/${wsEncoded}/blobs/${encodeURIComponent(remoteBlobId)}/commit`,
        {
          method: 'POST',
          signal,
        }
      );
    } catch (error) {
      mapBlobQuotaError(error);
    }
  }

  override async delete(
    key: string,
    _permanently: boolean,
    signal?: AbortSignal
  ): Promise<void> {
    const workspaceKey = this.requireWorkspaceKey();
    const remoteBlobId = await deriveRemoteBlobId(
      workspaceKey,
      this.spaceId,
      key
    );
    await this.connection.requestJson<void>(
      `/v1/workspaces/${encodeURIComponent(this.spaceId)}/blobs/${encodeURIComponent(remoteBlobId)}`,
      {
        method: 'DELETE',
        signal,
      }
    );
  }

  override async release(): Promise<void> {
    // Deletions are permanent immediately on the sync server.
  }

  override async list(
    signal?: AbortSignal,
    options?: { requireComplete?: boolean }
  ): Promise<ListedBlobRecord[]> {
    const workspaceKey = this.requireWorkspaceKey();
    const response = await this.connection.requestJson<ListBlobsResponse>(
      `/v1/workspaces/${encodeURIComponent(this.spaceId)}/blobs`,
      { signal }
    );
    const records: ListedBlobRecord[] = [];
    for (const item of response.blobs) {
      try {
        const decodedTag = await decryptBlobKeyTag(
          workspaceKey,
          this.spaceId,
          item.encryptedKeyTag
        );
        let key = decodedTag;
        let mime = 'application/octet-stream';
        if (decodedTag.startsWith('{')) {
          try {
            const parsed = JSON.parse(decodedTag) as {
              k?: unknown;
              m?: unknown;
            };
            if (typeof parsed.k === 'string') key = parsed.k;
            if (typeof parsed.m === 'string' && parsed.m) mime = parsed.m;
          } catch {
            // Fall back to raw blob key string.
          }
        }
        records.push({
          key,
          mime,
          size: item.sizeBytes,
          createdAt: item.createdAt ? new Date(item.createdAt) : undefined,
        });
      } catch {
        // Background sync can use a partial list, but a backup would omit files.
        if (options?.requireComplete) {
          throw new Error(
            'Some attachments could not be identified. Backup incomplete.'
          );
        }
      }
    }
    return records;
  }
}
