import 'fake-indexeddb/auto';

import { afterEach, describe, expect, test, vi } from 'vitest';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';

import {
  IndexedDBBlobStorage,
  IndexedDBBlobSyncStorage,
  IndexedDBDocStorage,
  IndexedDBDocSyncStorage,
} from '../impls/idb';
import { SpaceStorage } from '../storage';
import { Sync } from '../sync';
import { DocSyncImpl } from '../sync/doc';
import { generateWorkspaceKey } from './crypto';
import {
  NotaSyncConnection,
  NotaSyncDocStorage,
  type NotaSyncWebSocketConstructor,
  type NotaSyncWebSocketLike,
} from './nota-sync';

/**
 * In-process simulation of cloud/sync-server HTTP + WebSocket protocol to verify
 * full two-device nbstore DocSyncPeer E2EE convergence and zero-knowledge storage.
 */
class FakeNotaSyncServer {
  private seq = 0;
  readonly storedCiphertexts: Uint8Array[] = [];
  private readonly updates = new Map<
    string,
    Array<{
      seq: number;
      clientUpdateId: string;
      ciphertextBase64: string;
      createdAt: string;
    }>
  >();
  private readonly snapshots = new Map<
    string,
    { compactedUpToSeq: number; ciphertextBase64: string; updatedAt: string }
  >();
  private readonly sockets = new Set<FakeWs>();

  private key(wsId: string, docId: string) {
    return `${wsId}\0${docId}`;
  }

  registerSocket(ws: FakeWs) {
    this.sockets.add(ws);
  }

  unregisterSocket(ws: FakeWs) {
    this.sockets.delete(ws);
  }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth !== 'Bearer valid-session-token') {
      return new Response('Unauthorized', { status: 401 });
    }

    const docsMatch = /^\/v1\/workspaces\/([^/]+)\/docs$/.exec(url.pathname);
    if (docsMatch && method === 'GET') {
      const wsId = decodeURIComponent(docsMatch[1]);
      const afterSeq = Number(url.searchParams.get('afterSeq') ?? '0');
      const docs: Record<string, { seq: number; updatedAt: string }> = {};
      for (const [k, snap] of this.snapshots.entries()) {
        if (!k.startsWith(`${wsId}\0`)) continue;
        const docId = k.slice(wsId.length + 1);
        if (snap.compactedUpToSeq > afterSeq) {
          docs[docId] = {
            seq: snap.compactedUpToSeq,
            updatedAt: snap.updatedAt,
          };
        }
      }
      for (const [k, list] of this.updates.entries()) {
        if (!k.startsWith(`${wsId}\0`)) continue;
        const docId = k.slice(wsId.length + 1);
        for (const u of list) {
          if (u.seq <= afterSeq) continue;
          if (!docs[docId] || u.seq > docs[docId].seq) {
            docs[docId] = { seq: u.seq, updatedAt: u.createdAt };
          }
        }
      }
      return Response.json({ docs });
    }

    const updatesMatch =
      /^\/v1\/workspaces\/([^/]+)\/docs\/([^/]+)\/updates$/.exec(url.pathname);
    if (updatesMatch && method === 'GET') {
      const wsId = decodeURIComponent(updatesMatch[1]);
      const docId = decodeURIComponent(updatesMatch[2]);
      const afterSeq = Number(url.searchParams.get('afterSeq') ?? '0');
      const limit = Math.max(
        1,
        Math.min(500, Number(url.searchParams.get('limit') ?? '200'))
      );
      const k = this.key(wsId, docId);
      const snap = this.snapshots.get(k) ?? null;
      const includeSnap =
        snap && snap.compactedUpToSeq > afterSeq ? snap : null;
      const minSeq = Math.max(afterSeq, includeSnap?.compactedUpToSeq ?? 0);
      const allRemaining = (this.updates.get(k) ?? []).filter(
        u => u.seq > minSeq
      );
      const page = allRemaining.slice(0, limit);
      const hasMore = allRemaining.length > limit;
      return Response.json({
        snapshot: includeSnap,
        updates: page,
        hasMore,
      });
    }

    if (updatesMatch && method === 'POST') {
      const wsId = decodeURIComponent(updatesMatch[1]);
      const docId = decodeURIComponent(updatesMatch[2]);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        clientUpdateId: string;
        ciphertextBase64: string;
      };
      const k = this.key(wsId, docId);
      const list = this.updates.get(k) ?? [];
      const existing = list.find(
        item => item.clientUpdateId === body.clientUpdateId
      );
      if (existing) {
        return Response.json({
          seq: existing.seq,
          updatedAt: existing.createdAt,
        });
      }
      const entry = {
        seq: ++this.seq,
        clientUpdateId: body.clientUpdateId,
        ciphertextBase64: body.ciphertextBase64,
        createdAt: new Date().toISOString(),
      };
      list.push(entry);
      this.updates.set(k, list);
      this.storedCiphertexts.push(
        new Uint8Array(Buffer.from(body.ciphertextBase64, 'base64'))
      );
      const payload = JSON.stringify({
        type: 'doc-update',
        workspaceId: wsId,
        docId,
        seq: entry.seq,
        ciphertextBase64: entry.ciphertextBase64,
        updatedAt: entry.createdAt,
      });
      for (const socket of this.sockets) {
        if (socket.workspaceId === wsId && socket.authed) {
          socket.deliver(payload);
        }
      }
      return Response.json(
        { seq: entry.seq, updatedAt: entry.createdAt },
        { status: 201 }
      );
    }

    const snapMatch =
      /^\/v1\/workspaces\/([^/]+)\/docs\/([^/]+)\/snapshot$/.exec(url.pathname);
    if (snapMatch && method === 'PUT') {
      const wsId = decodeURIComponent(snapMatch[1]);
      const docId = decodeURIComponent(snapMatch[2]);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        compactedUpToSeq: number;
        ciphertextBase64: string;
      };
      const k = this.key(wsId, docId);
      const updatedAt = new Date().toISOString();
      this.snapshots.set(k, {
        compactedUpToSeq: body.compactedUpToSeq,
        ciphertextBase64: body.ciphertextBase64,
        updatedAt,
      });
      this.storedCiphertexts.push(
        new Uint8Array(Buffer.from(body.ciphertextBase64, 'base64'))
      );
      this.updates.set(
        k,
        (this.updates.get(k) ?? []).filter(u => u.seq > body.compactedUpToSeq)
      );
      return Response.json({
        compactedUpToSeq: body.compactedUpToSeq,
        updatedAt,
      });
    }

    return new Response('Not Found', { status: 404 });
  };
}

function createFakeWsCtor(
  server: FakeNotaSyncServer
): NotaSyncWebSocketConstructor {
  return class extends FakeWs {
    constructor(url: string) {
      super(url, server);
    }
  };
}

class FakeWs implements NotaSyncWebSocketLike {
  readyState = 1;
  authed = false;
  readonly workspaceId: string;
  private readonly listeners = new Map<string, Set<(event: any) => void>>();

  constructor(
    url: string,
    private readonly server: FakeNotaSyncServer
  ) {
    const match = /\/v1\/workspaces\/([^/]+)\/ws$/.exec(url);
    this.workspaceId = match ? decodeURIComponent(match[1]) : '';
    queueMicrotask(() => this.dispatch('open', {}));
  }

  addEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: any) => void
  ): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: any) => void
  ): void {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string): void {
    const msg = JSON.parse(data) as { type: string; token?: string };
    if (msg.type === 'auth' && msg.token === 'valid-session-token') {
      this.authed = true;
      this.server.registerSocket(this);
      this.deliver(
        JSON.stringify({
          type: 'authenticated',
          workspaceId: this.workspaceId,
        })
      );
    }
  }

  deliver(data: string): void {
    if (this.readyState === 1) {
      this.dispatch('message', { data });
    }
  }

  close(): void {
    this.readyState = 3;
    this.server.unregisterSocket(this);
    this.dispatch('close', {});
  }

  private dispatch(type: string, event: any) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

const stops: Array<() => void> = [];
afterEach(() => {
  stops.splice(0).forEach(stop => stop());
});

async function createLocalDevice(id: string, flavour: string) {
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

function readDocText(bin: Uint8Array) {
  const doc = new Doc();
  applyUpdate(doc, bin);
  const text = doc.getText('text').toString();
  const props = doc.getMap('props').toJSON();
  doc.destroy();
  return { text, props };
}

describe('Nota Sync version negotiation', () => {
  test('sends the same release and schema to HTTP and live sync and stops on a rolling upgrade', async () => {
    const server = new FakeNotaSyncServer();
    const sockets: FakeWs[] = [];
    let auth: unknown;
    const connection = new NotaSyncConnection({
      workspaceId: 'release',
      serverBaseUrl: 'https://sync.example',
      accessToken: 'valid-session-token',
      appVersion: '1.2.3',
      webSocketConstructor: class extends FakeWs {
        constructor(url: string) {
          super(url, server);
          sockets.push(this);
        }
        override send(data: string) {
          auth = JSON.parse(data);
          super.send(data);
        }
      },
      fetchImpl: async (_url, init) => {
        const headers = new Headers(init?.headers);
        expect(headers.get('X-Nota-Sync-Schema')).toBe('1');
        expect(headers.get('X-Nota-App-Version')).toBe('1.2.3');
        return new Response(null, { status: 204 });
      },
    });
    stops.push(() => connection.disconnect(true));
    connection.connect();
    await connection.waitForConnected();
    expect(auth).toMatchObject({
      type: 'auth',
      syncSchemaVersion: 1,
      appVersion: '1.2.3',
    });
    await connection.requestJson('/docs');
    const [socket] = sockets;
    socket.deliver(
      JSON.stringify({
        type: 'error',
        code: 'SYNC_VERSION_MISMATCH',
        message: 'Update Nota.',
      })
    );
    expect(connection.status).toBe('closed');
    expect(socket.readyState).toBe(3);
    await expect(connection.requestJson('/docs')).rejects.toMatchObject({
      status: 426,
      message: 'Update Nota.',
    });
  });

  test('pauses on HTTP 426 without signing out or retrying incompatible writes', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            code: 'SYNC_VERSION_MISMATCH',
            error: 'Update this device.',
          }),
          { status: 426 }
        )
    );
    const connection = new NotaSyncConnection({
      workspaceId: 'stale',
      serverBaseUrl: 'https://sync.example',
      accessToken: 'valid-session-token',
      appVersion: '1.2.3',
      enableWebSocket: false,
      fetchImpl,
    });
    const signOut = vi.fn();
    connection.onAuthRequired(signOut);
    connection.connect();
    await connection.waitForConnected();
    for (let i = 0; i < 2; i++) {
      await expect(connection.requestJson('/docs')).rejects.toMatchObject({
        status: 426,
        message: 'Update this device.',
      });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
    expect(connection.status).toBe('closed');
    connection.disconnect();
  });
});

describe('NotaSyncDocStorage E2EE convergence', () => {
  test.each(['push', 'doc-update', 'doc-sync-needed', 'legacy cursor'])(
    'recovers a missed notification after a later %s and skips verified reopens',
    async later => {
      const server = new FakeNotaSyncServer();
      const options = {
        id: crypto.randomUUID(),
        serverBaseUrl: 'https://sync.example',
        accessToken: 'valid-session-token',
        workspaceKey: generateWorkspaceKey(),
        catchUpPageLimit: 1,
        fetchImpl: server.fetch,
        webSocketConstructor: createFakeWsCtor(server),
      };
      const local = await createLocalDevice(options.id, 'device-a');
      const docs = local.get('doc');
      const metadata = local.get('docSync');
      const writer = new NotaSyncDocStorage(options);
      const docId = 'shared';
      const edit = (key: string) => {
        const doc = new Doc();
        doc.getMap('props').set(key, true);
        return { docId, bin: encodeStateAsUpdate(doc) };
      };
      const readLocal = async () =>
        readDocText((await docs.getDoc(docId))!.bin).props;
      const connect = async () => {
        const remote = new NotaSyncDocStorage(options);
        const pull = vi.spyOn(remote, 'getDocDiff');
        const sync = new DocSyncImpl(
          { local: docs, remotes: { 'nota-sync': remote } },
          metadata
        );
        const stop = () => {
          sync.stop();
          remote.connection.disconnect(true);
        };
        stops.push(stop);
        remote.connection.connect();
        sync.start();
        await sync.waitForSynced();
        return {
          sync,
          pull,
          stop,
          socket: remote.connection.inner.ws as FakeWs,
        };
      };

      const seed = edit('base');
      await writer.pushDocUpdate(seed);
      if (later === 'legacy cursor') {
        const clock = await docs.pushDocUpdate(seed);
        await metadata.setPeerPushedClock('nota-sync', clock);
        const missed = await writer.pushDocUpdate(edit('missed'));
        // Earlier clients could persist the latest sequence despite a gap.
        await metadata.setPeerRemoteClock('nota-sync', missed);
        await metadata.setPeerPulledRemoteClock('nota-sync', missed);
      } else {
        const first = await connect();
        server.unregisterSocket(first.socket);
        await writer.pushDocUpdate(edit('missed')); // seq 2 is lost in transit
        if (later === 'push') {
          await docs.pushDocUpdate(edit('later')); // seq 3, no WS echo
        } else {
          if (later === 'doc-update') server.registerSocket(first.socket);
          await writer.pushDocUpdate(edit('later'));
          if (later === 'doc-sync-needed') {
            first.socket.deliver(
              JSON.stringify({
                type: later,
                workspaceId: options.id,
                docId,
                seq: 3,
              })
            );
          }
          await vi.waitFor(async () =>
            expect(await readLocal()).toHaveProperty('later')
          );
        }
        await first.sync.waitForSynced();
        expect(server.storedCiphertexts).toHaveLength(3);
        if (later !== 'doc-sync-needed') {
          expect(await readLocal()).toEqual({ base: true, later: true });
        }
        first.stop();
      }

      const reopened = await connect();
      const expected =
        later === 'legacy cursor'
          ? { base: true, missed: true }
          : { base: true, missed: true, later: true };
      expect(readDocText((await writer.getDoc(docId))!.bin).props).toEqual(
        expected
      );
      expect(await readLocal()).toEqual(expected);
      expect(reopened.pull).toHaveBeenCalledTimes(
        later === 'doc-sync-needed' ? 0 : 1
      );
      reopened.stop();
      const verified = await connect();
      expect(verified.pull).not.toHaveBeenCalled();
    }
  );

  test('syncs two devices in real time over WebSocket with zero plaintext reaching the server', async () => {
    const server = new FakeNotaSyncServer();
    const workspaceId = crypto.randomUUID();
    const workspaceKey = generateWorkspaceKey();

    const localA = await createLocalDevice(workspaceId, 'nota-sync-a');
    const localB = await createLocalDevice(workspaceId, 'nota-sync-b');

    const remoteA = new SpaceStorage({
      doc: new NotaSyncDocStorage({
        id: workspaceId,
        serverBaseUrl: 'https://api.thenota.app',
        accessToken: 'valid-session-token',
        workspaceKey,
        compactThreshold: 3,
        fetchImpl: server.fetch,
        webSocketConstructor: createFakeWsCtor(server),
      }),
    });
    const remoteB = new SpaceStorage({
      doc: new NotaSyncDocStorage({
        id: workspaceId,
        serverBaseUrl: 'https://api.thenota.app',
        accessToken: 'valid-session-token',
        workspaceKey,
        compactThreshold: 3,
        fetchImpl: server.fetch,
        webSocketConstructor: createFakeWsCtor(server),
      }),
    });
    remoteA.connect();
    remoteB.connect();
    await Promise.all([remoteA.waitForConnected(), remoteB.waitForConnected()]);

    const syncA = new Sync({ local: localA, remotes: { nota: remoteA } });
    const syncB = new Sync({ local: localB, remotes: { nota: remoteB } });
    syncA.start();
    syncB.start();
    stops.push(() => {
      syncA.stop();
      syncB.stop();
      remoteA.disconnect();
      remoteB.disconnect();
    });

    // Both devices edit the same note concurrently.
    const docA = new Doc();
    docA.getText('text').insert(0, 'Encrypted Note Alpha');
    docA.getMap('props').set('fromA', true);
    await localA
      .get('doc')
      .pushDocUpdate({ docId: 'note-1', bin: encodeStateAsUpdate(docA) });

    const docB = new Doc();
    docB.getMap('props').set('fromB', true);
    await localB
      .get('doc')
      .pushDocUpdate({ docId: 'note-1', bin: encodeStateAsUpdate(docB) });

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 8000;
      const check = async () => {
        const a = await localA.get('doc').getDoc('note-1');
        const b = await localB.get('doc').getDoc('note-1');
        if (a && b) {
          const parsedA = readDocText(a.bin);
          const parsedB = readDocText(b.bin);
          if (
            parsedA.text === 'Encrypted Note Alpha' &&
            parsedA.props['fromA'] === true &&
            parsedA.props['fromB'] === true &&
            parsedB.text === parsedA.text &&
            parsedB.props['fromA'] === true &&
            parsedB.props['fromB'] === true
          ) {
            resolve();
            return;
          }
        }
        if (Date.now() > deadline) {
          reject(
            new Error('Timed out waiting for two-device E2EE convergence')
          );
          return;
        }
        setTimeout(() => void check(), 40);
      };
      void check();
    });

    // Server never saw plaintext note text or property names.
    expect(server.storedCiphertexts.length).toBeGreaterThanOrEqual(2);
    for (const ciphertext of server.storedCiphertexts) {
      const decoded = new TextDecoder().decode(ciphertext);
      expect(decoded).not.toContain('Encrypted Note Alpha');
      expect(decoded).not.toContain('fromA');
      expect(decoded).not.toContain('fromB');
    }

    // Wrong workspace key cannot decrypt synced notes from the server.
    const wrongStorage = new NotaSyncDocStorage({
      id: workspaceId,
      serverBaseUrl: 'https://api.thenota.app',
      accessToken: 'valid-session-token',
      workspaceKey: generateWorkspaceKey(),
      enableWebSocket: false,
      fetchImpl: server.fetch,
    });
    await expect(wrongStorage.getDoc('note-1')).rejects.toThrow();
  });

  test('does not lose earlier history when a later push/WS arrives before HTTP catch-up and compacts safely across pagination', async () => {
    const server = new FakeNotaSyncServer();
    const workspaceId = crypto.randomUUID();
    const workspaceKey = generateWorkspaceKey();

    const writer = new NotaSyncDocStorage({
      id: workspaceId,
      serverBaseUrl: 'https://api.thenota.app',
      accessToken: 'valid-session-token',
      workspaceKey,
      enableWebSocket: false,
      fetchImpl: server.fetch,
    });

    // Writer pushes 5 sequential edits (seq 1..5) while reader has not fetched yet.
    const ydoc = new Doc();
    for (let i = 1; i <= 5; i++) {
      ydoc.getMap('props').set(`k${i}`, i);
      await writer.pushDocUpdate({
        docId: 'shared',
        bin: encodeStateAsUpdate(ydoc),
      });
    }

    // Reader pushes edit #6 before ever calling getDoc('shared').
    const reader = new NotaSyncDocStorage({
      id: workspaceId,
      serverBaseUrl: 'https://api.thenota.app',
      accessToken: 'valid-session-token',
      workspaceKey,
      catchUpPageLimit: 2,
      enableWebSocket: false,
      fetchImpl: server.fetch,
    });
    const readerDoc = new Doc();
    readerDoc.getMap('props').set('k6', 6);
    await reader.pushDocUpdate({
      docId: 'shared',
      bin: encodeStateAsUpdate(readerDoc),
    });

    // Compaction on reader must catch up seq 1..5 across pages and preserve all 6 keys.
    await reader.compactDoc('shared');

    const freshClient = new NotaSyncDocStorage({
      id: workspaceId,
      serverBaseUrl: 'https://api.thenota.app',
      accessToken: 'valid-session-token',
      workspaceKey,
      enableWebSocket: false,
      fetchImpl: server.fetch,
    });
    const loaded = await freshClient.getDoc('shared');
    expect(loaded).not.toBeNull();
    expect(readDocText(loaded!.bin).props).toEqual({
      k1: 1,
      k2: 2,
      k3: 3,
      k4: 4,
      k5: 5,
      k6: 6,
    });
  });

  test('merges concurrent offline edits on the same line and to-dos without data loss and saves a pre-merge local checkpoint', async () => {
    const server = new FakeNotaSyncServer();
    const workspaceId = crypto.randomUUID();
    const workspaceKey = generateWorkspaceKey();

    const localA = await createLocalDevice(workspaceId, 'nota-conflict-a');
    const localB = await createLocalDevice(workspaceId, 'nota-conflict-b');

    const makeRemote = () =>
      new SpaceStorage({
        doc: new NotaSyncDocStorage({
          id: workspaceId,
          serverBaseUrl: 'https://api.thenota.app',
          accessToken: 'valid-session-token',
          workspaceKey,
          enableWebSocket: false,
          fetchImpl: server.fetch,
        }),
      });

    const syncUntil = async (
      local: SpaceStorage,
      check: () => Promise<boolean>
    ) => {
      const remote = makeRemote();
      remote.connect();
      await remote.waitForConnected();
      const sync = new Sync({ local, remotes: { nota: remote } });
      sync.start();
      try {
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          if (await check()) return;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw new Error('Timed out waiting for conflict sync step.');
      } finally {
        sync.stop();
        remote.disconnect();
      }
    };

    // 1. Seed initial shared note on Device A and sync it to Device B.
    const baseDoc = new Doc();
    baseDoc.getText('text').insert(0, 'Line 1: Buy milk');
    baseDoc.getMap('props').set('todo:ship', false);
    await localA.get('doc').pushDocUpdate({
      docId: 'daily-note',
      bin: encodeStateAsUpdate(baseDoc),
    });

    await syncUntil(localA, async () => server.storedCiphertexts.length >= 1);
    await syncUntil(localB, async () => {
      const rec = await localB.get('doc').getDoc('daily-note');
      return Boolean(rec && readDocText(rec.bin).text === 'Line 1: Buy milk');
    });

    // 2. Both devices go offline and edit the EXACT same line + to-do list concurrently.
    const docA = new Doc();
    const snapA = await localA.get('doc').getDoc('daily-note');
    applyUpdate(docA, snapA!.bin);
    docA.getText('text').insert(docA.getText('text').length, ' (Desktop)');
    docA.getMap('props').set('todo:review', false);
    await localA.get('doc').pushDocUpdate({
      docId: 'daily-note',
      bin: encodeStateAsUpdate(docA),
    });

    const docB = new Doc();
    const snapB = await localB.get('doc').getDoc('daily-note');
    applyUpdate(docB, snapB!.bin);
    docB
      .getText('text')
      .insert(docB.getText('text').length, ' + eggs (Mobile)');
    docB.getMap('props').set('todo:ship', true);
    await localB.get('doc').pushDocUpdate({
      docId: 'daily-note',
      bin: encodeStateAsUpdate(docB),
    });

    // 3. Device A reconnects first ("who saves first"), then Device B reconnects second, then A pulls merged state.
    await syncUntil(localA, async () => server.storedCiphertexts.length >= 2);
    await syncUntil(localB, async () => {
      const rec = await localB.get('doc').getDoc('daily-note');
      if (!rec) return false;
      const parsed = readDocText(rec.bin);
      return (
        parsed.text.includes('(Desktop)') &&
        parsed.text.includes('+ eggs (Mobile)') &&
        server.storedCiphertexts.length >= 3
      );
    });
    await syncUntil(localA, async () => {
      const rec = await localA.get('doc').getDoc('daily-note');
      if (!rec) return false;
      const parsed = readDocText(rec.bin);
      return (
        parsed.text.includes('(Desktop)') &&
        parsed.text.includes('+ eggs (Mobile)')
      );
    });

    // 4. Both devices converged identically and kept BOTH same-line edits + BOTH to-do changes.
    const finalA = readDocText(
      (await localA.get('doc').getDoc('daily-note'))!.bin
    );
    const finalB = readDocText(
      (await localB.get('doc').getDoc('daily-note'))!.bin
    );
    expect(finalA.text).toBe(finalB.text);
    expect(finalA.text).toContain('Line 1: Buy milk');
    expect(finalA.text).toContain('(Desktop)');
    expect(finalA.text).toContain('+ eggs (Mobile)');
    expect(finalA.props).toEqual({
      'todo:ship': true,
      'todo:review': false,
    });
    expect(finalB.props).toEqual(finalA.props);

    // 5. Device B automatically saved a pre-merge local checkpoint in on-device history!
    const historiesB = await localB.get('doc').listHistories?.('daily-note');
    expect(historiesB && historiesB.length).toBeGreaterThanOrEqual(1);
    const preMerge = await localB
      .get('doc')
      .getHistory?.('daily-note', historiesB![0].timestamp);
    expect(preMerge).not.toBeNull();
    const preMergeParsed = readDocText(preMerge!.bin);
    expect(preMergeParsed.text).toBe('Line 1: Buy milk + eggs (Mobile)');
    expect(preMergeParsed.props).toEqual({ 'todo:ship': true });
  });
});
