import {
  base64ToUint8Array,
  uint8ArrayToBase64,
} from '@nota/core/modules/workspace-engine';

type Page = { id: string; docId: string };
type Version = Page & { timestamp: number };

export interface MobileHistoryPlugin {
  createDocHistory(options: Version & { bin: string }): Promise<void>;
  listDocHistories(
    options: Page & { before?: number; limit: number }
  ): Promise<{ timestamps: number[] }>;
  getDocHistory(options: Version): Promise<{ bins: string[] }>;
  deleteDocHistory(options: Version): Promise<void>;
  pushUpdateForRollback(
    options: Version & { bin: string }
  ): Promise<{ timestamp: number }>;
}

export function mobileHistory(plugin: MobileHistoryPlugin) {
  return {
    async hasDocHistory() {
      return true;
    },
    async createDocHistory(
      id: string,
      snapshot: { docId: string; timestamp: Date; bin: Uint8Array }
    ) {
      await plugin.createDocHistory({
        id,
        docId: snapshot.docId,
        timestamp: snapshot.timestamp.getTime(),
        bin: await uint8ArrayToBase64(snapshot.bin),
      });
    },
    async listDocHistories(
      id: string,
      docId: string,
      before: Date | undefined,
      limit: number
    ) {
      const { timestamps } = await plugin.listDocHistories({
        id,
        docId,
        before: before?.getTime(),
        limit,
      });
      return timestamps.map(ms => ({ docId, timestamp: new Date(ms) }));
    },
    async getDocHistory(id: string, docId: string, timestamp: Date) {
      const { bins } = await plugin.getDocHistory({
        id,
        docId,
        timestamp: timestamp.getTime(),
      });
      return bins.length
        ? { docId, timestamp, bins: bins.map(bin => base64ToUint8Array(bin)) }
        : null;
    },
    async deleteDocHistory(id: string, docId: string, timestamp: Date) {
      await plugin.deleteDocHistory({
        id,
        docId,
        timestamp: timestamp.getTime(),
      });
    },
    async pushUpdateForRollback(
      id: string,
      docId: string,
      update: Uint8Array,
      expected: Date
    ) {
      const { timestamp } = await plugin.pushUpdateForRollback({
        id,
        docId,
        bin: await uint8ArrayToBase64(update),
        timestamp: expected.getTime(),
      });
      return new Date(timestamp);
    },
  };
}
