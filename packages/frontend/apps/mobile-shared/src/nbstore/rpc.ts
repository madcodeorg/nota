// AsyncCall synthesizes even own property descriptors for missing methods.
// Let SQLite detect optional operations on a plain object from the handshake.
export function selectRpcMethods<T extends object>(
  rpc: T,
  methods: readonly (keyof T)[]
): T {
  return Object.fromEntries(methods.map(name => [name, rpc[name]])) as T;
}

export function collectTransferables(value: unknown): Transferable[] {
  const seen = new Set<ArrayBuffer>();
  const stack: unknown[] = [value];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') {
      continue;
    }

    if (current instanceof Uint8Array) {
      const { buffer, byteOffset, byteLength } = current;
      if (
        buffer instanceof ArrayBuffer &&
        byteOffset === 0 &&
        byteLength > 0 &&
        byteLength === buffer.byteLength
      ) {
        seen.add(buffer);
      }
      continue;
    }

    if (current instanceof ArrayBuffer) {
      if (current.byteLength > 0) {
        seen.add(current);
      }
      continue;
    }

    if (Array.isArray(current)) {
      for (const item of current) {
        stack.push(item);
      }
      continue;
    }

    for (const entry of Object.values(current as Record<string, unknown>)) {
      if (entry && typeof entry === 'object') {
        stack.push(entry);
      }
    }
  }

  return Array.from(seen);
}
