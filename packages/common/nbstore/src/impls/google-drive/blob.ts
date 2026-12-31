import {
  decryptBlob,
  decryptBlobKeyTag,
  deriveRemoteBlobId,
  encryptBlob,
  encryptBlobKeyTag,
} from '../../e2ee';
import {
  type BlobRecord,
  BlobStorageBase,
  type ListedBlobRecord,
} from '../../storage';
import {
  driveQueryValue,
  getOrCreateGoogleDriveConnection,
  type GoogleDriveConnection,
  type GoogleDriveTokens,
} from './connection';
import { driveContentHash } from './doc';

interface GoogleDriveBlobStorageOptions {
  id: string;
  tokens?: GoogleDriveTokens | null;
  accountId?: string;
  /** Pinned encryption mode. When `'e2ee'`, operations fail closed if `workspaceKey` is missing. */
  encryptionMode?: 'e2ee' | 'plaintext';
  /** Optional 256-bit workspace key; when set, blobs and their identities/MIME are E2E encrypted. */
  workspaceKey?: Uint8Array;
}

const DRIVE_KEY_PROP_CHUNK = 110;
const MAX_DRIVE_KEY_PROP_CHUNKS = 4;

function splitKeyTagProperties(tag: string): Record<string, string> {
  if (tag.length <= DRIVE_KEY_PROP_CHUNK) {
    return { ek: tag };
  }
  const chunkCount = Math.ceil(tag.length / DRIVE_KEY_PROP_CHUNK);
  if (chunkCount > MAX_DRIVE_KEY_PROP_CHUNKS) {
    throw new Error(
      'Encrypted blob key tag exceeds Google Drive property limit.'
    );
  }
  const props: Record<string, string> = {};
  for (let i = 0; i < chunkCount; i++) {
    props[`ek${i}`] = tag.slice(
      i * DRIVE_KEY_PROP_CHUNK,
      (i + 1) * DRIVE_KEY_PROP_CHUNK
    );
  }
  return props;
}

function readKeyTagProperties(
  properties?: Record<string, string>
): string | null {
  if (!properties) return null;
  if (properties['ek']) return properties['ek'];
  if (!properties['ek0']) return null;
  let combined = '';
  for (let i = 0; i < MAX_DRIVE_KEY_PROP_CHUNKS && properties[`ek${i}`]; i++) {
    combined += properties[`ek${i}`];
  }
  return combined;
}

export class GoogleDriveBlobStorage extends BlobStorageBase {
  static readonly identifier = 'google-drive:blob';

  override readonly isReadonly = false;

  readonly connection: GoogleDriveConnection;

  private readonly spaceId: string;
  private readonly encryptionMode?: 'e2ee' | 'plaintext';
  private workspaceKey?: Uint8Array;

  constructor(options: GoogleDriveBlobStorageOptions) {
    super();
    this.spaceId = options.id;
    this.encryptionMode = options.encryptionMode;
    this.workspaceKey = options.workspaceKey
      ? options.workspaceKey.slice()
      : undefined;
    this.connection = getOrCreateGoogleDriveConnection({
      tokens: options.tokens,
      accountId: options.accountId,
      connectionKey: options.id,
    });
  }

  setWorkspaceKey(workspaceKey: Uint8Array | null): void {
    this.workspaceKey = workspaceKey ? workspaceKey.slice() : undefined;
  }

  private requireWorkspaceKeyIfEncrypted(): Uint8Array | undefined {
    if (this.encryptionMode === 'e2ee' && !this.workspaceKey) {
      throw new Error(
        'Encrypted Google Drive workspace is locked. Unlock your sync key first.'
      );
    }
    return this.workspaceKey;
  }

  private async blobName(
    key: string,
    workspaceKey: Uint8Array | undefined
  ): Promise<string> {
    if (workspaceKey) {
      const remoteId = await deriveRemoteBlobId(
        workspaceKey,
        this.spaceId,
        key
      );
      return `ws_${this.spaceId}_blob_e2ee_${remoteId}`;
    }
    return `ws_${this.spaceId}_blob_${key}`;
  }

  override async get(
    key: string,
    _signal?: AbortSignal
  ): Promise<BlobRecord | null> {
    const workspaceKey = this.requireWorkspaceKeyIfEncrypted();
    const name = await this.blobName(key, workspaceKey);
    const files = await this.connection.searchFiles(
      `name = '${driveQueryValue(name)}' and trashed = false`
    );

    if (!files.length) return null;

    const file = files[0];
    const raw = await this.connection.downloadFile(file.id);
    if (
      file.properties?.['sha256'] &&
      (await driveContentHash(raw)) !== file.properties['sha256']
    )
      throw new Error('Drive attachment content does not match its identity.');
    const createdAt = file.modifiedTime
      ? new Date(file.modifiedTime)
      : undefined;

    if (workspaceKey) {
      const decrypted = await decryptBlob(workspaceKey, this.spaceId, key, raw);
      return {
        key,
        data: decrypted.data,
        mime: decrypted.mime,
        createdAt,
      };
    }

    const mime = file.properties?.['mime'] ?? 'application/octet-stream';
    return { key, data: raw, mime, createdAt };
  }

  override async set(blob: BlobRecord, _signal?: AbortSignal): Promise<void> {
    const workspaceKey = this.requireWorkspaceKeyIfEncrypted();
    const name = await this.blobName(blob.key, workspaceKey);
    const existing = await this.connection.searchFiles(
      `name = '${driveQueryValue(name)}' and trashed = false`
    );

    if (existing.length) {
      const raw = await this.connection.downloadFile(existing[0].id);
      const existingData = workspaceKey
        ? (await decryptBlob(workspaceKey, this.spaceId, blob.key, raw)).data
        : raw;
      if (
        (await driveContentHash(existingData)) !==
        (await driveContentHash(blob.data))
      )
        throw new Error(
          'Drive attachment identity contains conflicting data. Original local media retained.'
        );
      // Uploading again means a device uses it; stop any pending cleanup.
      if (existing[0].properties?.['unusedSince'])
        await this.connection.updateFileProperties(existing[0].id, {
          unusedSince: null,
        });
    } else if (workspaceKey) {
      const encrypted = await encryptBlob(
        workspaceKey,
        this.spaceId,
        blob.key,
        blob.data,
        { mime: blob.mime }
      );
      const keyTag = await encryptBlobKeyTag(
        workspaceKey,
        this.spaceId,
        blob.key
      );
      await this.connection.createFile(
        name,
        encrypted,
        'application/octet-stream',
        {
          e2ee: '1',
          sha256: await driveContentHash(encrypted),
          ...splitKeyTagProperties(keyTag),
        }
      );
    } else {
      await this.connection.createFile(name, blob.data, blob.mime, {
        mime: blob.mime,
        sha256: await driveContentHash(blob.data),
      });
    }
  }

  override async delete(
    key: string,
    _permanently: boolean,
    _signal?: AbortSignal
  ): Promise<void> {
    // Removed media can still be referenced by another offline device or history.
    // Retain remote content until a cross-device garbage collection protocol exists.
    void key;
  }

  override async release(_signal?: AbortSignal): Promise<void> {
    // No-op: Google Drive manages trash lifecycle externally.
  }

  override async list(_signal?: AbortSignal): Promise<ListedBlobRecord[]> {
    const workspaceKey = this.requireWorkspaceKeyIfEncrypted();
    const e2eePrefix = `ws_${this.spaceId}_blob_e2ee_`;
    if (workspaceKey) {
      const files = await this.connection.searchFiles(
        `name contains '${driveQueryValue(e2eePrefix)}' and trashed = false`
      );
      const records: ListedBlobRecord[] = [];
      for (const file of files) {
        if (!file.name.startsWith(e2eePrefix)) continue;
        const tag = readKeyTagProperties(file.properties);
        if (!tag) continue;
        const key = await decryptBlobKeyTag(workspaceKey, this.spaceId, tag);
        records.push({
          key,
          mime: 'application/octet-stream',
          size: file.size ? Number(file.size) : 0,
          createdAt: file.modifiedTime
            ? new Date(file.modifiedTime)
            : undefined,
        });
      }
      return records;
    }

    const prefix = `ws_${this.spaceId}_blob_`;
    const files = await this.connection.searchFiles(
      `name contains '${driveQueryValue(prefix)}' and trashed = false`
    );

    return files
      .filter(
        file =>
          file.name.startsWith(prefix) && !file.name.startsWith(e2eePrefix)
      )
      .map(file => {
        const key = file.name.slice(prefix.length);
        const mime = file.properties?.['mime'] ?? 'application/octet-stream';
        const size = file.size ? Number(file.size) : 0;
        const createdAt = file.modifiedTime
          ? new Date(file.modifiedTime)
          : undefined;

        return { key, mime, size, createdAt };
      });
  }
}
