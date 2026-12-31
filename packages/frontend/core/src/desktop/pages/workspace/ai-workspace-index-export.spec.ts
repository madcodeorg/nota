/**
 * @vitest-environment happy-dom
 */
import type { AffineTextAttributes } from '@blocksuite/affine/shared/types';
import { type DeltaInsert, Text } from '@blocksuite/affine/store';
import { WorkspaceImpl } from '@nota/core/modules/workspace/impls/workspace';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Doc as YDoc, encodeStateAsUpdate } from 'yjs';

import {
  buildWorkspaceDocuments,
  startWorkspaceContentIndexSync,
  syncWorkspaceContentIndex,
} from './ai-workspace-index';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('workspace AI index embedded document isolation', () => {
  test('never copies a synced document into its readable parent', async () => {
    const rootDoc = new YDoc();
    const workspace = new WorkspaceImpl({ id: 'index-access', rootDoc });
    workspace.meta.initialize();
    try {
      const createNote = (id: string, title: string, content: string) => {
        const doc = workspace.createDoc(id);
        workspace.meta.setDocMeta(id, { title });
        doc.load();
        const store = doc.getStore();
        const page = store.addBlock('affine:page', { title: new Text(title) });
        const note = store.addBlock('affine:note', {}, page);
        store.addBlock('affine:paragraph', { text: new Text(content) }, note);
        return { note, store };
      };
      const parent = createNote(
        'parent',
        'Public meeting',
        'Public discussion'
      );
      createNote(
        'restricted',
        'Restricted title',
        'Confidential salary detail'
      );
      parent.store.addBlock(
        'affine:embed-synced-doc',
        { pageId: 'restricted' },
        parent.note
      );
      parent.store.addBlock(
        'affine:embed-linked-doc',
        { pageId: 'restricted' },
        parent.note
      );
      parent.store.addBlock(
        'affine:paragraph',
        {
          text: new Text([
            { insert: 'Decision applies to ' },
            {
              insert: ' ',
              attributes: { reference: { pageId: 'restricted' } },
            },
          ] as DeltaInsert<AffineTextAttributes>[]),
        },
        parent.note
      );
      const documents = await buildWorkspaceDocuments({
        accessForDocument: async ({ docId }) => docId === 'parent',
        workspace,
        workspaceId: workspace.id,
      });
      expect(documents).toHaveLength(1);
      expect(documents[0]?.markdown).toContain('Public discussion');
      expect(documents[0]?.markdown).not.toContain(
        'Confidential salary detail'
      );
      expect(documents[0]?.markdown).not.toContain('Restricted title');

      const readable = await buildWorkspaceDocuments({
        accessForDocument: async () => true,
        workspace,
        workspaceId: workspace.id,
      });
      expect(readable).toHaveLength(2);
      expect(
        readable.find(doc => doc.docId === 'restricted')?.markdown
      ).toContain('Confidential salary detail');
      expect(
        readable.find(doc => doc.docId === 'parent')?.markdown
      ).not.toContain('Confidential salary detail');
      // Target titles must not inherit the parent's downstream visibility.
      expect(
        readable.find(doc => doc.docId === 'parent')?.markdown
      ).not.toContain('Restricted title');
      expect(documents[0]?.markdown).toContain('Decision applies to');
    } finally {
      workspace.dispose();
      rootDoc.destroy();
    }
  });
});

describe('workspace AI index incremental sync', () => {
  type Request = { body: Record<string, any>; method: string; path: string };

  function setup(workspaceId: string, manifest: Response | null) {
    const rootDoc = new YDoc();
    const workspace = new WorkspaceImpl({ id: workspaceId, rootDoc });
    workspace.meta.initialize();
    const requests: Request[] = [];
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith('/v1/workspace/content/manifest')) {
          return manifest?.clone() ?? new Response('nope', { status: 500 });
        }
        const body = JSON.parse(String(init?.body));
        requests.push({ body, method: init?.method ?? 'GET', path: url });
        return Response.json({
          indexed: body.documents?.length ?? 0,
          removed: 0,
          total: 0,
          workspaceId,
        });
      })
    );
    const createNote = (id: string, content: string, updatedDate: number) => {
      const doc = workspace.createDoc(id);
      workspace.meta.setDocMeta(id, { title: id, updatedDate });
      doc.load();
      const store = doc.getStore({ id });
      const page = store.addBlock('affine:page', { title: new Text(id) });
      const note = store.addBlock('affine:note', {}, page);
      store.addBlock('affine:paragraph', { text: new Text(content) }, note);
    };
    return { createNote, requests, workspace };
  }

  const upserts = (requests: Request[]) =>
    requests.filter(request => request.path.endsWith('/upsert'));

  test('skips unchanged docs, exports changed ones without replacing, and deletes removed ones', async () => {
    const { createNote, requests, workspace } = setup('incremental-a', null);
    createNote('a', 'alpha', 1000);
    createNote('b', 'beta', 1000);
    const dispose = startWorkspaceContentIndexSync({
      accessForDocument: async () => true,
      debounceMs: 10,
      workspace,
      workspaceId: workspace.id,
    });
    try {
      // The failed manifest request falls back to a full replacement.
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(1));
      expect(upserts(requests)[0]?.body.replacement).toMatchObject({
        complete: true,
        page: 0,
      });
      expect(upserts(requests)[0]?.body.documents).toHaveLength(2);

      workspace.slots.docListUpdated.next();
      await vi.advanceTimersByTimeAsync(50);
      expect(requests).toHaveLength(1);

      workspace.meta.setDocMeta('b', { updatedDate: 2000 });
      await vi.advanceTimersByTimeAsync(50);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(2));
      const incremental = upserts(requests)[1]?.body;
      expect(incremental?.replacement).toBeUndefined();
      expect(
        incremental?.documents.map((doc: { docId: string }) => doc.docId)
      ).toEqual(['b']);

      workspace.removeDoc('a');
      await vi.advanceTimersByTimeAsync(50);
      await vi.waitFor(() =>
        expect(requests.at(-1)).toMatchObject({
          body: { docIds: ['a'], workspaceId: workspace.id },
          path: '/v1/workspace/content/delete',
        })
      );
      expect(upserts(requests)).toHaveLength(2);
    } finally {
      dispose();
      workspace.dispose();
    }
  });

  test('seeds the diff from the backend manifest on the first sync', async () => {
    const manifest = Response.json({
      documents: [
        { docId: 'a', updatedAt: new Date(1000).toISOString() },
        { docId: 'b', updatedAt: new Date(500).toISOString() },
        { docId: 'gone' },
      ],
      workspaceId: 'incremental-b',
    });
    const { createNote, requests, workspace } = setup(
      'incremental-b',
      manifest
    );
    createNote('a', 'alpha', 1000);
    createNote('b', 'beta', 1000);
    const dispose = startWorkspaceContentIndexSync({
      accessForDocument: async () => true,
      workspace,
      workspaceId: workspace.id,
    });
    try {
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(requests).toHaveLength(2));
      const [upsert, deletion] = requests;
      expect(upsert?.path).toBe('/v1/workspace/content/upsert');
      expect(upsert?.body.replacement).toBeUndefined();
      expect(
        upsert?.body.documents.map((doc: { docId: string }) => doc.docId)
      ).toEqual(['b']);
      expect(deletion?.body.docIds).toEqual(['gone']);
    } finally {
      dispose();
      workspace.dispose();
    }
  });

  test('lets only the lock owner sync and hands over when it is disposed', async () => {
    const { createNote, requests, workspace } = setup(
      'incremental-c',
      Response.json({ documents: [], workspaceId: 'incremental-c' })
    );
    createNote('a', 'alpha', 1000);
    let tail = Promise.resolve();
    const request = vi.fn(
      (
        _name: string,
        options: { signal: AbortSignal },
        callback: () => Promise<void>
      ) => {
        const run = tail.then(() =>
          options.signal.aborted
            ? Promise.reject(new Error('aborted'))
            : callback()
        );
        tail = run.catch(() => {});
        return run;
      }
    );
    vi.stubGlobal('navigator', { locks: { request } });
    const subscribe = vi.spyOn(workspace.slots.docListUpdated, 'subscribe');
    const create = () =>
      startWorkspaceContentIndexSync({
        accessForDocument: async () => true,
        debounceMs: 10,
        workspace,
        workspaceId: workspace.id,
      });
    const first = create();
    const second = create();
    try {
      expect(request.mock.calls[0]?.[0]).toBe('nota-ai-index:incremental-c');
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(1));
      expect(subscribe).toHaveBeenCalledTimes(1);

      first();
      await vi.advanceTimersByTimeAsync(2000);
      expect(subscribe).toHaveBeenCalledTimes(2);

      workspace.meta.setDocMeta('a', { updatedDate: 3000 });
      await vi.advanceTimersByTimeAsync(50);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(2));
    } finally {
      first();
      second();
      workspace.dispose();
    }
  });

  test('reuses one store per doc across repeated exports', async () => {
    const rootDoc = new YDoc();
    const workspace = new WorkspaceImpl({ id: 'store-reuse', rootDoc });
    workspace.meta.initialize();
    try {
      const doc = workspace.createDoc('a');
      workspace.meta.setDocMeta('a', { title: 'a' });
      doc.load();
      const store = doc.getStore({ id: 'a' });
      const page = store.addBlock('affine:page', { title: new Text('a') });
      const note = store.addBlock('affine:note', {}, page);
      store.addBlock('affine:paragraph', { text: new Text('alpha') }, note);

      const getStore = vi.spyOn(doc, 'getStore');
      const options = {
        accessForDocument: async () => true,
        workspace,
        workspaceId: workspace.id,
      };
      await buildWorkspaceDocuments(options);
      await buildWorkspaceDocuments(options);

      expect(getStore).toHaveBeenCalledTimes(2);
      expect(getStore.mock.calls.every(([arg]) => arg?.id === 'a')).toBe(true);
      expect(getStore.mock.results.every(r => r.value === store)).toBe(true);
    } finally {
      workspace.dispose();
      rootDoc.destroy();
    }
  });

  test('exports unloaded persisted docs via staging without deleting or retaining live stores', async () => {
    const { createNote, requests, workspace } = setup(
      'incremental-persisted',
      Response.json({ documents: [], workspaceId: 'incremental-persisted' })
    );
    const persistedBins = new Map<string, Uint8Array>();
    const seedPersistedDoc = (id: string, title: string, content: string) => {
      const builderRoot = new YDoc();
      const builderWorkspace = new WorkspaceImpl({
        id: workspace.id,
        rootDoc: builderRoot,
      });
      builderWorkspace.meta.initialize();
      try {
        const doc = builderWorkspace.createDoc(id);
        doc.load();
        const store = doc.getStore({ id });
        const page = store.addBlock('affine:page', { title: new Text(title) });
        const note = store.addBlock('affine:note', {}, page);
        store.addBlock('affine:paragraph', { text: new Text(content) }, note);
        persistedBins.set(id, encodeStateAsUpdate(doc.spaceDoc));
      } finally {
        builderWorkspace.dispose();
        builderRoot.destroy();
      }

      // Add only metadata to the live workspace; never call doc.load().
      workspace.createDoc(id);
      workspace.meta.setDocMeta(id, { title, updatedDate: 1500 });
    };

    // One already-loaded live doc, two unloaded persisted docs, one access-denied doc.
    createNote('open-doc', 'Visible open note', 2000);
    seedPersistedDoc('persisted-1', 'Persisted 1', 'Persisted marker one');
    seedPersistedDoc('persisted-2', 'Persisted 2', 'Persisted marker two');
    seedPersistedDoc('denied-doc', 'Secret Note', 'Confidential payload');

    const persistedDoc1 = workspace.getDoc('persisted-1')!;
    const getStoreSpy = vi.spyOn(persistedDoc1, 'getStore');
    const readDocUpdate = vi.fn(async (docId: string) => {
      return persistedBins.get(docId) ?? null;
    });

    const dispose = startWorkspaceContentIndexSync({
      accessForDocument: async ({ docId }) => docId !== 'denied-doc',
      readDocUpdate,
      workspace,
      workspaceId: workspace.id,
    });
    try {
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(1));

      const deletions = requests.filter(r => r.path.endsWith('/delete'));
      expect(deletions).toHaveLength(1);
      expect(deletions[0]?.body.docIds).toEqual(['denied-doc']);

      const indexedDocs = upserts(requests)[0]?.body.documents as Array<{
        docId: string;
        markdown: string;
      }>;
      expect(indexedDocs.map(doc => doc.docId).sort()).toEqual([
        'open-doc',
        'persisted-1',
        'persisted-2',
      ]);
      expect(
        indexedDocs.find(doc => doc.docId === 'persisted-1')?.markdown
      ).toContain('Persisted marker one');
      expect(
        indexedDocs.find(doc => doc.docId === 'persisted-2')?.markdown
      ).toContain('Persisted marker two');

      // Denied doc bytes were never read; live workspace docs stayed unloaded.
      expect(readDocUpdate).not.toHaveBeenCalledWith('denied-doc');
      expect(persistedDoc1.ready).toBe(false);
      expect(getStoreSpy).not.toHaveBeenCalled();
    } finally {
      dispose();
      workspace.dispose();
    }
  });

  test('does not delete or mark synced when storage read transiently fails', async () => {
    const { requests, workspace } = setup(
      'incremental-retry',
      Response.json({ documents: [], workspaceId: 'incremental-retry' })
    );
    const builderRoot = new YDoc();
    const builderWorkspace = new WorkspaceImpl({
      id: workspace.id,
      rootDoc: builderRoot,
    });
    builderWorkspace.meta.initialize();
    let bin: Uint8Array;
    try {
      const doc = builderWorkspace.createDoc('flaky');
      doc.load();
      const store = doc.getStore({ id: 'flaky' });
      const page = store.addBlock('affine:page', { title: new Text('Flaky') });
      const note = store.addBlock('affine:note', {}, page);
      store.addBlock('affine:paragraph', { text: new Text('Recovered') }, note);
      bin = encodeStateAsUpdate(doc.spaceDoc);
    } finally {
      builderWorkspace.dispose();
      builderRoot.destroy();
    }

    workspace.createDoc('flaky');
    workspace.meta.setDocMeta('flaky', { title: 'Flaky', updatedDate: 1000 });

    let attempts = 0;
    const readDocUpdate = vi.fn(async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error('temporary idb read error');
      }
      return bin;
    });

    const dispose = startWorkspaceContentIndexSync({
      accessForDocument: async () => true,
      debounceMs: 10,
      intervalMs: 100,
      readDocUpdate,
      workspace,
      workspaceId: workspace.id,
    });
    try {
      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(readDocUpdate).toHaveBeenCalledTimes(1));
      // Must NOT send a delete request for a doc that failed to load.
      expect(requests).toHaveLength(0);

      // Next safety-net tick retries and succeeds.
      await vi.advanceTimersByTimeAsync(110);
      await vi.waitFor(() => expect(upserts(requests)).toHaveLength(1));
      expect(upserts(requests)[0]?.body.documents[0]?.markdown).toContain(
        'Recovered'
      );
      expect(requests.filter(r => r.path.endsWith('/delete'))).toHaveLength(0);
    } finally {
      dispose();
      workspace.dispose();
    }
  });

  test('short-circuits cleanly when manifest returns 404 without loading docs', async () => {
    const { requests, workspace } = setup(
      'incremental-404',
      new Response('Not Found', { status: 404 })
    );
    workspace.createDoc('unloaded');
    workspace.meta.setDocMeta('unloaded', {
      title: 'Unloaded',
      updatedDate: 1,
    });
    const readDocUpdate = vi.fn(async () => null);
    const onError = vi.fn();

    const dispose = startWorkspaceContentIndexSync({
      accessForDocument: async () => true,
      onError,
      readDocUpdate,
      workspace,
      workspaceId: workspace.id,
    });
    try {
      await vi.advanceTimersByTimeAsync(2000);
      await Promise.resolve();
      expect(readDocUpdate).not.toHaveBeenCalled();
      expect(requests).toHaveLength(0);
      expect(onError).not.toHaveBeenCalled();
      expect(workspace.getDoc('unloaded')?.ready).toBe(false);
    } finally {
      dispose();
      workspace.dispose();
    }
  });

  test('awaits acquireDoc when syncing an unloaded doc directly', async () => {
    const rootDoc = new YDoc();
    let releaseCalls = 0;
    const workspace = new WorkspaceImpl({
      acquireDoc: docId => ({
        ready: Promise.resolve().then(() => {
          const doc = workspace.getDoc(docId)!;
          doc.load();
          const store = doc.getStore({ id: docId });
          const page = store.addBlock('affine:page', {
            title: new Text('Loaded lazily'),
          });
          const note = store.addBlock('affine:note', {}, page);
          store.addBlock(
            'affine:paragraph',
            { text: new Text('Lazy body content') },
            note
          );
        }),
        release: () => {
          releaseCalls++;
        },
      }),
      id: 'direct-acquire',
      rootDoc,
    });
    workspace.meta.initialize();
    workspace.createDoc('lazy-doc');
    workspace.meta.setDocMeta('lazy-doc', {
      title: 'Loaded lazily',
      updatedDate: 1000,
    });

    const requests: Array<{ body: Record<string, any>; path: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        requests.push({ body, path: url });
        return Response.json({
          indexed: body.documents?.length ?? 0,
          removed: 0,
          total: body.documents?.length ?? 0,
          workspaceId: workspace.id,
        });
      })
    );

    try {
      await syncWorkspaceContentIndex({
        accessForDocument: async () => true,
        documentIds: ['lazy-doc'],
        workspace,
        workspaceId: workspace.id,
      });
      expect(releaseCalls).toBe(1);
      expect(requests).toHaveLength(1);
      expect(requests[0]?.path).toBe('/v1/workspace/content/upsert');
      expect(requests[0]?.body.documents[0]?.markdown).toContain(
        'Lazy body content'
      );
    } finally {
      workspace.dispose();
      rootDoc.destroy();
    }
  });
});
