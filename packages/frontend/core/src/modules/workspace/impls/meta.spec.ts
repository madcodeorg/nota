import { describe, expect, test, vi } from 'vitest';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';

import { WorkspaceMetaImpl } from './meta';

function page(id: string) {
  return { id, title: id, tags: [], createDate: 1 };
}

describe('workspace document metadata', () => {
  test('edits the right page when indexes shift inside a transaction', () => {
    const doc = new Doc();
    const meta = new WorkspaceMetaImpl(doc);
    meta.initialize();
    meta.addDocMeta(page('a'));
    meta.addDocMeta(page('b'));

    doc.transact(() => {
      meta.addDocMeta(page('first'), 0);
      meta.setDocMeta('b', { title: 'Renamed' });
      meta.removeDocMeta('a');
      expect(meta.getDocMeta('first')?.title).toBe('first');
    });

    expect(meta.getDocMeta('a')).toBeUndefined();
    expect(meta.getDocMeta('b')?.title).toBe('Renamed');
    expect(meta.docMetas.map(doc => doc.id)).toEqual(['first', 'b']);
    doc.destroy();
  });

  test('tracks remote additions, renames, ID changes and removals', () => {
    const source = new Doc();
    const target = new Doc();
    const local = new WorkspaceMetaImpl(source);
    const remote = new WorkspaceMetaImpl(target);
    const sync = () => applyUpdate(target, encodeStateAsUpdate(source));
    const added = vi.fn();
    const removed = vi.fn();
    const updated = vi.fn();
    remote.docMetaAdded.subscribe(added);
    remote.docMetaRemoved.subscribe(removed);
    remote.docMetaUpdated.subscribe(updated);

    local.initialize();
    local.addDocMeta(page('a'));
    sync();
    expect(remote.getDocMeta('a')?.title).toBe('a');
    updated.mockClear();
    local.setDocMeta('a', { title: 'New title' });
    sync();
    expect(updated).toHaveBeenCalledOnce();
    expect(remote.getDocMeta('a')?.title).toBe('New title');
    local.setDocMeta('a', { id: 'b' });
    sync();
    expect(remote.getDocMeta('a')).toBeUndefined();
    expect(remote.getDocMeta('b')?.title).toBe('New title');
    local.removeDocMeta('b');
    sync();
    expect(remote.getDocMeta('b')).toBeUndefined();
    expect(added.mock.calls).toEqual([['a'], ['b']]);
    expect(removed.mock.calls).toEqual([['a'], ['b']]);
    source.destroy();
    target.destroy();
  });
});
