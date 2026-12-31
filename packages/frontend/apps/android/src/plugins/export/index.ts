import { registerPlugin } from '@capacitor/core';
import { uint8ArrayToBase64 } from '@nota/core/modules/workspace-engine';

const exportsPlugin = registerPlugin<{
  begin(): Promise<{ id: string }>;
  append(options: { id: string; data: string }): Promise<void>;
  save(options: {
    id: string;
    name: string;
    size: number;
  }): Promise<{ saved: boolean }>;
  discard(options: { id: string }): Promise<void>;
}>('NotaExport');

// Keep each Capacitor message bounded even for a full workspace with attachments.
const chunkSize = 512 * 1024;

export async function saveExport(
  blob: Blob,
  name: string,
  signal?: AbortSignal
) {
  signal?.throwIfAborted();
  const { id } = await exportsPlugin.begin();
  try {
    for (let offset = 0; offset < blob.size; offset += chunkSize) {
      signal?.throwIfAborted();
      const buffer = await blob.slice(offset, offset + chunkSize).arrayBuffer();
      const data = await uint8ArrayToBase64(new Uint8Array(buffer));
      await exportsPlugin.append({ id, data });
    }
    signal?.throwIfAborted();
    const { saved } = await exportsPlugin.save({ id, name, size: blob.size });
    if (!saved) throw new DOMException('Export cancelled.', 'AbortError');
  } finally {
    await exportsPlugin.discard({ id });
  }
}
