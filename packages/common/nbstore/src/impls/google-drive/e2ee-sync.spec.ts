import 'fake-indexeddb/auto';

import { afterEach, describe, expect, test, vi } from 'vitest';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';

import { generateWorkspaceKey } from '../../e2ee';
import { SpaceStorage } from '../../storage';
import { Sync } from '../../sync';
import {
  IndexedDBBlobStorage,
  IndexedDBBlobSyncStorage,
  IndexedDBDocStorage,
  IndexedDBDocSyncStorage,
} from '../idb';
import { FakeDrive } from './__tests__/fake-drive';
import { GoogleDriveBlobStorage } from './blob';
import { GoogleDriveConnection } from './connection';
import { GoogleDriveDocStorage } from './doc';

const tokens = {
  accessToken: 'owner-access',
  accountId: 'owner',
  expiresAt: Date.now() + 3600000,
};
const stops: Array<() => void> = [];
afterEach(() => {
  stops.splice(0).forEach(stop => stop());
  vi.unstubAllGlobals();
});

async function encryptedRemote(workspaceId: string, workspaceKey: Uint8Array) {
  const connection = new GoogleDriveConnection({ accountId: 'owner', tokens });
  connection.connect();
  stops.push(() => connection.disconnect(true));
  await connection.waitForConnected();
  const doc = new GoogleDriveDocStorage({
    id: workspaceId,
    accountId: 'owner',
    tokens,
    workspaceKey,
    pollingIntervalMs: 30,
    pushIntervalMs: 0,
  });
  const blob = new GoogleDriveBlobStorage({
    id: workspaceId,
    accountId: 'owner',
    tokens,
    workspaceKey,
  });
  Object.defineProperty(doc, 'connection', { value: connection });
  Object.defineProperty(blob, 'connection', { value: connection });
  return new SpaceStorage({ doc, blob });
}

async function device(id: string, flavour: string) {
  const options = { id, flavour, type: 'workspace' as const };
  const local = new SpaceStorage({
    doc: new IndexedDBDocStorage(options),
    docSync: new IndexedDBDocSyncStorage(options),
    blob: new IndexedDBBlobStorage(options),
    blobSync: new IndexedDBBlobSyncStorage(options),
  });
  local.connect();
  await local.waitForConnected();
  stops.push(() => local.disconnect());
  return local;
}

function readText(bin: Uint8Array) {
  const doc = new Doc();
  applyUpdate(doc, bin);
  const value = doc.getText('text').toString();
  doc.destroy();
  return value;
}

describe('E2EE Google Drive sync', () => {
  test('converges notes and attachments across two devices with zero plaintext in Drive', async () => {
    const drive = new FakeDrive();
    vi.stubGlobal('fetch', drive.fetch);
    const workspaceId = crypto.randomUUID();
    const workspaceKey = generateWorkspaceKey();

    const a = await device(workspaceId, 'e2ee-drive-a');
    const b = await device(workspaceId, 'e2ee-drive-b');

    const secretNote = 'TOP-SECRET-ROADMAP-2027';
    const docA = new Doc();
    docA.getText('text').insert(0, secretNote);
    await a
      .get('doc')
      .pushDocUpdate({ docId: 'secret-page', bin: encodeStateAsUpdate(docA) });

    const secretBytes = new TextEncoder().encode('PRIVATE-OPUS-RECORDING');
    await b.get('blob').set({
      key: 'meeting-recording-key',
      data: secretBytes,
      mime: 'audio/ogg',
    });

    const remoteA = await encryptedRemote(workspaceId, workspaceKey);
    const remoteB = await encryptedRemote(workspaceId, workspaceKey);
    const syncA = new Sync({ local: a, remotes: { drive: remoteA } });
    const syncB = new Sync({ local: b, remotes: { drive: remoteB } });
    syncA.start();
    syncB.start();
    stops.push(() => {
      syncA.stop();
      syncB.stop();
    });

    await vi.waitFor(
      async () => {
        const syncedB = await b.get('doc').getDoc('secret-page');
        expect(syncedB).not.toBeNull();
        expect(readText(syncedB!.bin)).toBe(secretNote);
      },
      { timeout: 15000 }
    );

    await vi.waitFor(
      async () => {
        const listed = await remoteA.get('blob').list();
        expect(listed.map(item => item.key)).toContain('meeting-recording-key');
      },
      { timeout: 15000 }
    );

    await syncA.blob.downloadBlob('meeting-recording-key');
    const downloaded = await a.get('blob').get('meeting-recording-key');
    expect(downloaded?.data).toEqual(secretBytes);
    expect(downloaded?.mime).toBe('audio/ogg');

    // Verify Google Drive holds zero plaintext note text, blob content, blob key, or real MIME.
    expect(drive.files.size).toBeGreaterThanOrEqual(2);
    for (const stored of drive.files.values()) {
      const asText = new TextDecoder().decode(stored.content);
      expect(asText).not.toContain(secretNote);
      expect(asText).not.toContain('PRIVATE-OPUS-RECORDING');
      expect(stored.file.name).not.toContain('meeting-recording-key');
      expect(stored.file.properties?.['e2ee']).toBe('1');
      expect(stored.file.properties?.['mime']).toBeUndefined();
    }

    // Wrong workspace key cannot decrypt synced notes, cannot locate HMAC-obfuscated blobs, and cannot decrypt blob key tags.
    const wrongRemote = await encryptedRemote(
      workspaceId,
      generateWorkspaceKey()
    );
    await expect(
      wrongRemote.get('doc').getDoc('secret-page')
    ).rejects.toThrow();
    expect(
      await wrongRemote.get('blob').get('meeting-recording-key')
    ).toBeNull();
    await expect(wrongRemote.get('blob').list()).rejects.toThrow();
  }, 30000);

  test('compacts encrypted updates into an encrypted snapshot and recovers after lost upload', async () => {
    const drive = new FakeDrive();
    vi.stubGlobal('fetch', drive.fetch);
    const workspaceId = crypto.randomUUID();
    const workspaceKey = generateWorkspaceKey();

    const remote = await encryptedRemote(workspaceId, workspaceKey);
    const docStorage = remote.get('doc') as GoogleDriveDocStorage;

    const doc = new Doc();
    doc.getText('text').insert(0, 'Hello ');
    const u1 = encodeStateAsUpdate(doc);
    drive.loseNextUpload = true;
    await expect(
      docStorage.pushDocUpdate({ docId: 'p1', bin: u1 })
    ).rejects.toThrow('Response lost');
    // Retry succeeds idempotently without creating duplicate Drive files.
    await docStorage.pushDocUpdate({ docId: 'p1', bin: u1 });
    expect(drive.files.size).toBe(1);

    doc.getText('text').insert(6, 'E2EE World');
    await docStorage.pushDocUpdate({
      docId: 'p1',
      bin: encodeStateAsUpdate(doc),
    });
    expect(drive.files.size).toBe(2);

    await docStorage.compactDoc('p1');
    expect(drive.files.size).toBe(1);
    const [onlyFile] = [...drive.files.values()];
    expect(onlyFile.file.name).toContain('_snapshot_e2ee_');
    expect(new TextDecoder().decode(onlyFile.content)).not.toContain(
      'E2EE World'
    );

    const reader = await encryptedRemote(workspaceId, workspaceKey);
    const loaded = await reader.get('doc').getDoc('p1');
    expect(readText(loaded!.bin)).toBe('Hello E2EE World');
  });

  test('pinned e2ee mode fails closed when locked and does not read plaintext Drive files', async () => {
    const drive = new FakeDrive();
    vi.stubGlobal('fetch', drive.fetch);
    const workspaceId = crypto.randomUUID();
    const connection = new GoogleDriveConnection({
      accountId: 'owner',
      tokens,
    });
    connection.connect();
    stops.push(() => connection.disconnect(true));
    await connection.waitForConnected();

    // Locked e2ee workspace refuses both doc and blob operations instead of falling back to plaintext.
    const lockedDoc = new GoogleDriveDocStorage({
      id: workspaceId,
      accountId: 'owner',
      tokens,
      encryptionMode: 'e2ee',
      pushIntervalMs: 0,
    });
    const lockedBlob = new GoogleDriveBlobStorage({
      id: workspaceId,
      accountId: 'owner',
      tokens,
      encryptionMode: 'e2ee',
    });
    Object.defineProperty(lockedDoc, 'connection', { value: connection });
    Object.defineProperty(lockedBlob, 'connection', { value: connection });

    await expect(lockedDoc.getDoc('p1')).rejects.toThrow(/locked/i);
    await expect(
      lockedDoc.pushDocUpdate({ docId: 'p1', bin: new Uint8Array([1, 2]) })
    ).rejects.toThrow(/locked/i);
    await expect(lockedBlob.get('b1')).rejects.toThrow(/locked/i);
    await expect(
      lockedBlob.set({
        key: 'b1',
        data: new Uint8Array([1]),
        mime: 'image/png',
      })
    ).rejects.toThrow(/locked/i);
    await expect(lockedBlob.list()).rejects.toThrow(/locked/i);

    // An encrypted Drive storage ignores unencrypted legacy files in the same Drive folder.
    const plainDoc = new GoogleDriveDocStorage({
      id: workspaceId,
      accountId: 'owner',
      tokens,
      encryptionMode: 'plaintext',
      pushIntervalMs: 0,
    });
    Object.defineProperty(plainDoc, 'connection', { value: connection });
    const ydoc = new Doc();
    ydoc.getText('text').insert(0, 'legacy-plaintext');
    await plainDoc.pushDocUpdate({
      docId: 'legacy',
      bin: encodeStateAsUpdate(ydoc),
    });

    const unlockedE2ee = await encryptedRemote(
      workspaceId,
      generateWorkspaceKey()
    );
    expect(await unlockedE2ee.get('doc').getDoc('legacy')).toBeNull();
  });
});

test('losing the key during a Drive lookup cannot downgrade an attachment upload', async () => {
  const blob = new GoogleDriveBlobStorage({
    id: crypto.randomUUID(),
    encryptionMode: 'e2ee',
    workspaceKey: generateWorkspaceKey(),
  });
  const upload = vi.fn();
  Object.defineProperty(blob, 'connection', {
    value: {
      searchFiles: async () => {
        blob.setWorkspaceKey(null);
        return [];
      },
      createFile: upload,
    },
  });
  const data = new TextEncoder().encode('secret photo');
  await blob.set({ key: 'photo', data, mime: 'image/png' });
  expect(upload).toHaveBeenCalledWith(
    expect.stringContaining('_blob_e2ee_'),
    expect.any(Uint8Array),
    'application/octet-stream',
    expect.objectContaining({ e2ee: '1' })
  );
  expect(upload.mock.calls[0][1]).not.toEqual(data);
  await expect(
    blob.set({ key: 'photo', data, mime: 'image/png' })
  ).rejects.toThrow(/locked/);
});
