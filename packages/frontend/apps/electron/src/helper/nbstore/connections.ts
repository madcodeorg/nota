import type { NativeDBApis } from '@nota/nbstore/sqlite';

// The workspace renderer and background worker share one native pool. Only
// coalesce overlapping opens: workspace removal can explicitly close the pool.
export function createStorageConnections(
  pool: Pick<NativeDBApis, 'connect' | 'disconnect'>
) {
  const opening = new Map<string, Promise<void | true>>();
  const closing = new Map<string, Promise<void>>();
  const references = new Map<string, number>();

  function release(id: string, count: number, failed = false) {
    const held = references.get(id);
    if (!held) return;
    const remaining = held - count;
    if (remaining > 0) {
      references.set(id, remaining);
      return;
    }
    references.delete(id);
    if (failed) return;
    const close = pool.disconnect(id).finally(() => closing.delete(id));
    closing.set(id, close);
    return close;
  }

  return function forRenderer() {
    const owned = new Map<string, number>();
    let closed = false;

    async function connect(id: string): Promise<true> {
      let pending = opening.get(id);
      if (!pending) {
        const close = closing.get(id);
        pending = (
          close ? close.then(() => pool.connect(id)) : pool.connect(id)
        ).finally(() => opening.delete(id));
        opening.set(id, pending);
      }
      // Reserve a reference before yielding so a port closing during an
      // open cannot tear down another renderer's database.
      references.set(id, (references.get(id) ?? 0) + 1);
      try {
        await pending;
      } catch (error) {
        await release(id, 1, true);
        throw error;
      }
      if (closed) await release(id, 1);
      else owned.set(id, (owned.get(id) ?? 0) + 1);
      return true;
    }

    async function disconnect(id: string, count = 1) {
      const held = owned.get(id);
      if (!held) return;
      if (held === count) owned.delete(id);
      else owned.set(id, held - count);
      await release(id, count);
    }

    return {
      connect,
      disconnect: (id: string) => disconnect(id),
      async dispose() {
        closed = true;
        await Promise.all(
          Array.from(owned, ([id, count]) => disconnect(id, count))
        );
      },
    };
  };
}
