import { SqliteDocStorage } from '@nota/nbstore/sqlite';

// Android groups the two ordered reads into one bridge request while retaining
// the existing SQLite write path. Atomic compaction is desktop-only.
export class AndroidSqliteDocStorage extends SqliteDocStorage {
  protected override async getDocSnapshotAndUpdates(docId: string) {
    const read = this.db.getDocSnapshotAndUpdates;
    if (!read) return super.getDocSnapshotAndUpdates(docId);
    const { snapshot, updates } = await read(docId);
    return { snapshot: snapshot ?? null, updates };
  }
}
