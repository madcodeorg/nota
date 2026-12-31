import { beforeEach, expect, test, vi } from 'vitest';

import { saveExport } from './index';

const plugin = vi.hoisted(() => ({
  begin: vi.fn(),
  append: vi.fn(),
  save: vi.fn(),
  discard: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));
vi.mock(
  '@nota/core/modules/workspace-engine',
  () => import('@nota/core/modules/workspace-engine/utils/base64')
);

beforeEach(() => {
  vi.resetAllMocks();
  plugin.begin.mockResolvedValue({ id: 'draft' });
  plugin.save.mockResolvedValue({ saved: true });
});

test('stages binary chunks in order and waits for the Android file provider', async () => {
  const bytes = new Uint8Array(600_000).map((_, index) => index % 253);
  const destination = Promise.withResolvers<{ saved: boolean }>();
  plugin.save.mockReturnValueOnce(destination.promise);
  const saving = saveExport(new Blob([bytes]), 'notes.bs.zip');
  await vi.waitFor(() => expect(plugin.save).toHaveBeenCalledOnce());
  expect(plugin.append.mock.calls).toHaveLength(2);
  const parts = plugin.append.mock.calls.map(([{ data }]) =>
    Buffer.from(data, 'base64')
  );
  expect(Buffer.concat(parts).equals(bytes)).toBe(true);
  expect(plugin.save).toHaveBeenCalledWith({
    id: 'draft',
    name: 'notes.bs.zip',
    size: bytes.length,
  });
  expect(plugin.discard).not.toHaveBeenCalled();
  destination.resolve({ saved: true });
  await saving;
  expect(plugin.discard).toHaveBeenCalledExactlyOnceWith({ id: 'draft' });
});

test('cancelling the picker releases the export without reporting success', async () => {
  plugin.save.mockResolvedValueOnce({ saved: false });
  await expect(
    saveExport(new Blob(['a,b']), 'notes.csv')
  ).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(plugin.discard).toHaveBeenCalledOnce();
});

test('an interrupted transfer clears its draft without opening the picker', async () => {
  const request = new AbortController();
  plugin.append.mockImplementationOnce(() => request.abort());
  await expect(
    saveExport(new Blob(['abc']), 'test.zip', request.signal)
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(plugin.save).not.toHaveBeenCalled();
  expect(plugin.discard).toHaveBeenCalledOnce();
});

test('a failed write releases its draft and allows a new export', async () => {
  plugin.save.mockRejectedValueOnce(new Error('Out of space'));
  await expect(saveExport(new Blob(['abc']), 'test.zip')).rejects.toThrow(
    'Out of space'
  );
  expect(plugin.discard).toHaveBeenCalledOnce();
  await saveExport(new Blob(['def']), 'retry.zip');
  expect(plugin.save).toHaveBeenCalledTimes(2);
});
