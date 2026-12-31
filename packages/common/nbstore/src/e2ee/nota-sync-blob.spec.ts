import { describe, expect, test, vi } from 'vitest';

import { OverCapacityError, OverSizeError } from '../storage';
import { encryptedBlobSize, generateWorkspaceKey } from './crypto';
import { NotaSyncBlobStorage } from './nota-sync-blob';

interface StoredBlobEntry {
  remoteBlobId: string;
  encryptedKeyTag: string;
  sizeBytes: number;
  createdAt: string;
  committed: boolean;
  bytes?: Uint8Array;
}

function createFakeBlobServer(
  opts: { quotaBytes?: number; maxBlobBytes?: number } = {}
) {
  const quotaBytes = opts.quotaBytes ?? 10 * 1024 * 1024;
  const maxBlobBytes = opts.maxBlobBytes ?? 5 * 1024 * 1024;
  const entries = new Map<string, StoredBlobEntry>();
  const objectUrls = new Map<string, string>();

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.startsWith('https://s3.local/upload/')) {
      const remoteBlobId = decodeURIComponent(
        url.slice('https://s3.local/upload/'.length)
      );
      const entry = entries.get(remoteBlobId);
      if (!entry) return new Response('Not found', { status: 404 });
      const body = init?.body as Blob;
      entry.bytes = new Uint8Array(await body.arrayBuffer());
      return new Response('', { status: 200 });
    }

    if (url.startsWith('https://s3.local/download/')) {
      const remoteBlobId = decodeURIComponent(
        url.slice('https://s3.local/download/'.length)
      );
      const entry = entries.get(remoteBlobId);
      if (!entry?.bytes) return new Response('Not found', { status: 404 });
      return new Response(entry.bytes.slice().buffer, { status: 200 });
    }

    const parsed = new URL(url);
    const path = parsed.pathname;

    if (method === 'POST' && path.endsWith('/blobs/upload-url')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        remoteBlobId: string;
        encryptedKeyTag: string;
        sizeBytes: number;
      };
      if (body.sizeBytes > maxBlobBytes) {
        return new Response(
          JSON.stringify({
            error: 'File too large',
            code: 'FILE_TOO_LARGE',
          }),
          { status: 413 }
        );
      }
      const used = [...entries.values()]
        .filter(e => e.committed)
        .reduce((sum, e) => sum + e.sizeBytes, 0);
      if (used + body.sizeBytes > quotaBytes) {
        return new Response(
          JSON.stringify({
            error: 'Storage quota exceeded',
            code: 'QUOTA_EXCEEDED',
          }),
          { status: 413 }
        );
      }
      entries.set(body.remoteBlobId, {
        remoteBlobId: body.remoteBlobId,
        encryptedKeyTag: body.encryptedKeyTag,
        sizeBytes: body.sizeBytes,
        createdAt: new Date().toISOString(),
        committed: false,
      });
      const uploadUrl = `https://s3.local/upload/${encodeURIComponent(body.remoteBlobId)}`;
      objectUrls.set(body.remoteBlobId, uploadUrl);
      return new Response(
        JSON.stringify({
          uploadUrl,
          remoteBlobId: body.remoteBlobId,
          expiresInSeconds: 900,
        }),
        { status: 200 }
      );
    }

    const commitMatch = /\/blobs\/([^/]+)\/commit$/.exec(path);
    if (method === 'POST' && commitMatch) {
      const id = decodeURIComponent(commitMatch[1]);
      const entry = entries.get(id);
      if (!entry?.bytes) {
        return new Response(JSON.stringify({ error: 'Not found' }), {
          status: 404,
        });
      }
      entry.committed = true;
      entry.sizeBytes = entry.bytes.byteLength;
      return new Response(
        JSON.stringify({
          remoteBlobId: id,
          sizeBytes: entry.sizeBytes,
          updatedAt: entry.createdAt,
        }),
        { status: 200 }
      );
    }

    const dlMatch = /\/blobs\/([^/]+)\/download-url$/.exec(path);
    if (method === 'GET' && dlMatch) {
      const id = decodeURIComponent(dlMatch[1]);
      const entry = entries.get(id);
      if (!entry?.committed) {
        return new Response(JSON.stringify({ error: 'Not found' }), {
          status: 404,
        });
      }
      return new Response(
        JSON.stringify({
          downloadUrl: `https://s3.local/download/${encodeURIComponent(id)}`,
          sizeBytes: entry.sizeBytes,
          createdAt: entry.createdAt,
          expiresInSeconds: 900,
        }),
        { status: 200 }
      );
    }

    if (method === 'GET' && path.endsWith('/blobs')) {
      return new Response(
        JSON.stringify({
          blobs: [...entries.values()]
            .filter(e => e.committed)
            .map(e => ({
              remoteBlobId: e.remoteBlobId,
              encryptedKeyTag: e.encryptedKeyTag,
              sizeBytes: e.sizeBytes,
              createdAt: e.createdAt,
            })),
        }),
        { status: 200 }
      );
    }

    const delMatch = /\/blobs\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && delMatch) {
      entries.delete(decodeURIComponent(delMatch[1]));
      return new Response(null, { status: 204 });
    }

    return new Response('Not found', { status: 404 });
  };

  return { entries, fetchImpl };
}

describe('NotaSyncBlobStorage', () => {
  test.each([0, 4 * 1024 * 1024 + 1])(
    'checks the actual uploaded size before starting a %i byte upload',
    async size => {
      const file = {
        key: 'a.bin',
        mime: 'application/octet-stream',
        data: new Uint8Array(size),
      };
      const limit = encryptedBlobSize(size, file.mime);
      const server = createFakeBlobServer({ maxBlobBytes: limit });
      const fetchImpl = vi.fn(server.fetchImpl);
      const credentials = {
        accessToken: 'token-1',
        workspaceKey: generateWorkspaceKey(),
      };
      const storage = new NotaSyncBlobStorage({
        id: 'ws_limit',
        serverBaseUrl: 'https://sync.example',
        ...credentials,
        fetchImpl,
        maxBlobBytes: limit - 1,
      });
      await expect(storage.set(file)).rejects.toBeInstanceOf(OverSizeError);
      expect(fetchImpl).not.toHaveBeenCalled();
      storage.setCredentials({ ...credentials, maxBlobBytes: limit });
      await storage.set(file);
      expect([...server.entries.values()][0].bytes?.byteLength).toBe(limit);
    }
  );
  test('encrypts blobs and key metadata end-to-end across presigned S3 upload, list, download, and delete', async () => {
    const server = createFakeBlobServer();
    const wk = generateWorkspaceKey();
    const storage = new NotaSyncBlobStorage({
      id: 'ws_e2ee_blob',
      serverBaseUrl: 'https://sync.example',
      accessToken: 'token-1',
      workspaceKey: wk,
      fetchImpl: server.fetchImpl,
    });

    const plaintext = new TextEncoder().encode(
      'secret-attachment-binary-payload'
    );
    await storage.set({
      key: 'diagram-secret.png',
      mime: 'image/png',
      data: plaintext,
    });

    // Server never sees plaintext blob key, MIME type, or bytes.
    expect(server.entries.size).toBe(1);
    const [stored] = [...server.entries.values()];
    expect(stored.remoteBlobId).not.toContain('diagram-secret');
    expect(stored.encryptedKeyTag).not.toContain('diagram-secret');
    expect(stored.encryptedKeyTag).not.toContain('image/png');
    const rawText = new TextDecoder().decode(stored.bytes ?? new Uint8Array());
    expect(rawText).not.toContain('secret-attachment-binary-payload');

    // List decrypts original key and mime.
    const listed = await storage.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.key).toBe('diagram-secret.png');
    expect(listed[0]?.mime).toBe('image/png');

    // Download decrypts exact bytes.
    const downloaded = await storage.get('diagram-secret.png');
    expect(downloaded?.mime).toBe('image/png');
    expect(downloaded?.data).toEqual(plaintext);

    // Wrong workspace key cannot read the blob.
    const otherKey = generateWorkspaceKey();
    const otherStorage = new NotaSyncBlobStorage({
      id: 'ws_e2ee_blob',
      serverBaseUrl: 'https://sync.example',
      accessToken: 'token-1',
      workspaceKey: otherKey,
      fetchImpl: server.fetchImpl,
    });
    expect(await otherStorage.get('diagram-secret.png')).toBeNull();
    expect(await otherStorage.list()).toEqual([]);

    // Delete removes remote encrypted blob.
    await storage.delete('diagram-secret.png', true);
    expect(await storage.get('diagram-secret.png')).toBeNull();
  });

  test('a full backup requires all attachment names to be readable', async () => {
    const server = createFakeBlobServer();
    const storage = new NotaSyncBlobStorage({
      id: 'ws_backup',
      serverBaseUrl: 'https://sync.example',
      accessToken: 'token-1',
      workspaceKey: generateWorkspaceKey(),
      fetchImpl: server.fetchImpl,
    });
    for (const key of ['first', 'second']) {
      await storage.set({ key, mime: 'text/plain', data: new Uint8Array([1]) });
    }
    const [first] = [...server.entries.values()];
    first.encryptedKeyTag = 'unreadable';
    expect((await storage.list()).map(file => file.key)).toEqual(['second']);
    await expect(
      storage.list(undefined, { requireComplete: true })
    ).rejects.toThrow(/attachments/i);
  });

  test('fails closed when locked and maps 413 server responses to OverSizeError and OverCapacityError', async () => {
    const server = createFakeBlobServer({
      quotaBytes: 400,
      maxBlobBytes: 300,
    });
    const wk = generateWorkspaceKey();
    const storage = new NotaSyncBlobStorage({
      id: 'ws_limits',
      serverBaseUrl: 'https://sync.example',
      accessToken: null,
      workspaceKey: null,
      fetchImpl: server.fetchImpl,
    });

    // Locked workspace refuses reads and writes.
    await expect(storage.list()).rejects.toThrow(/locked/i);
    await expect(
      storage.set({
        key: 'a.txt',
        mime: 'text/plain',
        data: new Uint8Array([1, 2, 3]),
      })
    ).rejects.toThrow(/locked/i);

    // Unlock via setCredentials.
    storage.setCredentials({ accessToken: 'token-1', workspaceKey: wk });

    // Oversized single file maps to OverSizeError.
    await expect(
      storage.set({
        key: 'huge.bin',
        mime: 'application/octet-stream',
        data: new Uint8Array(350),
      })
    ).rejects.toBeInstanceOf(OverSizeError);

    // Upload #1 succeeds (~180 encrypted bytes), Upload #2 overflows 400-byte quota -> OverCapacityError.
    await storage.set({
      key: 'first.bin',
      mime: 'application/octet-stream',
      data: new Uint8Array(120),
    });
    await expect(
      storage.set({
        key: 'second.bin',
        mime: 'application/octet-stream',
        data: new Uint8Array(120),
      })
    ).rejects.toBeInstanceOf(OverCapacityError);
  });
});
