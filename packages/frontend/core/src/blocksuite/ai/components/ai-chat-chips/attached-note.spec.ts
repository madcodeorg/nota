// @vitest-environment happy-dom
import type { Store } from '@blocksuite/affine/store';
import { beforeEach, expect, test, vi } from 'vitest';

import { extractMarkdownFromDoc } from '../../utils/extract';
import { readAttachedNote } from './attached-note';

vi.mock('../../utils/extract', () => ({ extractMarkdownFromDoc: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

function attachedNote(ready: Promise<void>) {
  const release = vi.fn();
  const acquireDoc = vi.fn(() => ({ ready, release }));
  const doc = {
    id: 'unopened',
    ready: true,
    workspace: { acquireDoc },
  } as unknown as Store;
  return { doc, acquireDoc, release };
}

test('waits for storage even when the store reports ready and retains it through export', async () => {
  const loaded = Promise.withResolvers<void>();
  const exported = Promise.withResolvers<string>();
  const { doc, acquireDoc, release } = attachedNote(loaded.promise);
  vi.mocked(extractMarkdownFromDoc).mockReturnValue(exported.promise);
  const result = readAttachedNote(doc);
  expect(extractMarkdownFromDoc).not.toHaveBeenCalled();
  expect(acquireDoc).toHaveBeenCalledWith('unopened');
  loaded.resolve();
  await Promise.resolve();
  expect(extractMarkdownFromDoc).toHaveBeenCalledWith(doc);
  expect(release).not.toHaveBeenCalled();
  exported.resolve('Saved note');
  await expect(result).resolves.toBe('Saved note');
  expect(release).toHaveBeenCalledOnce();
});

test('releases the document without exporting when storage fails', async () => {
  const loaded = Promise.withResolvers<void>();
  const { doc, release } = attachedNote(loaded.promise);
  const result = readAttachedNote(doc);
  loaded.reject(new Error('Storage failed'));
  await expect(result).rejects.toThrow('Storage failed');
  expect(extractMarkdownFromDoc).not.toHaveBeenCalled();
  expect(release).toHaveBeenCalledOnce();
});

test('releases the document when Markdown export fails', async () => {
  const { doc, release } = attachedNote(Promise.resolve());
  vi.mocked(extractMarkdownFromDoc).mockRejectedValue(
    new Error('Export failed')
  );
  await expect(readAttachedNote(doc)).rejects.toThrow('Export failed');
  expect(release).toHaveBeenCalledOnce();
});

test('loads in-memory notes in workspaces without storage leases', async () => {
  const load = vi.fn();
  const doc = { workspace: {}, ready: false, load } as unknown as Store;
  vi.mocked(extractMarkdownFromDoc).mockResolvedValue('In memory');
  await expect(readAttachedNote(doc)).resolves.toBe('In memory');
  expect(load).toHaveBeenCalledOnce();
});
