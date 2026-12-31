import { expect, test, vi } from 'vitest';

import { createStorageConnections } from '../../src/helper/nbstore/connections';

function fixture() {
  const pool = {
    connect: vi.fn(async (_id: string) => {}),
    disconnect: vi.fn(async (_id: string) => {}),
  };
  const renderer = createStorageConnections(pool);
  return { pool, view: renderer(), worker: renderer() };
}

test('shares startup and keeps the worker connected after the view closes', async () => {
  const { pool, view, worker } = fixture();
  const opening = Promise.withResolvers<void>();
  pool.connect.mockReturnValueOnce(opening.promise);
  const first = view.connect('local');
  const second = worker.connect('local');
  expect(pool.connect).toHaveBeenCalledExactlyOnceWith('local');
  await worker.connect('independent');
  await view.dispose();
  opening.resolve();
  await Promise.all([first, second]);
  expect(pool.disconnect).not.toHaveBeenCalled();
  await worker.disconnect('local');
  expect(pool.disconnect).toHaveBeenCalledExactlyOnceWith('local');
  await worker.dispose();
  expect(pool.disconnect).toHaveBeenLastCalledWith('independent');
});

test('a failed migration rejects both callers and a retry can open and close', async () => {
  const { pool, view, worker } = fixture();
  pool.connect.mockRejectedValueOnce(new Error('migration'));
  const attempts = [view.connect('local'), worker.connect('local')];
  await Promise.all(attempts.map(p => expect(p).rejects.toThrow('migration')));
  await worker.connect('local');
  expect(pool.connect).toHaveBeenCalledTimes(2);
  await view.disconnect('local');
  expect(pool.disconnect).not.toHaveBeenCalled();
  await worker.dispose();
  expect(pool.disconnect).toHaveBeenCalledExactlyOnceWith('local');
});

test('a reopen waits for the last native close', async () => {
  const { pool, view, worker } = fixture();
  const closing = Promise.withResolvers<void>();
  pool.disconnect.mockReturnValueOnce(closing.promise);
  await view.connect('local');
  const closed = view.disconnect('local');
  const reopened = worker.connect('local');
  expect(pool.connect).toHaveBeenCalledOnce();
  closing.resolve();
  await Promise.all([closed, reopened]);
  expect(pool.connect).toHaveBeenCalledTimes(2);
  await worker.dispose();
});
