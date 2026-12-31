import type { DocMode } from '@blocksuite/affine/model';
import { Entity, LiveData } from '@nota/infra';
import { map } from 'rxjs';

import type { DocsStore } from '../stores/docs';
import { DocRecord } from './record';

export class DocRecordList extends Entity {
  constructor(private readonly store: DocsStore) {
    super();
  }

  private readonly pool = new Map<string, DocRecord>();

  private getRecord(id: string) {
    let record = this.pool.get(id);
    if (!record) {
      record = this.framework.createEntity(DocRecord, { id });
      this.pool.set(id, record);
    }
    return record;
  }

  // Opening one note only needs membership and its own record. Keep the
  // complete record list lazy for consumers that actually enumerate it.
  private readonly ids$ = LiveData.from(
    this.store.watchDocIds().pipe(map(ids => new Set(ids))),
    new Set<string>()
  );

  public readonly docsMap$ = this.ids$.map(
    ids => new Map(Array.from(ids, id => [id, this.getRecord(id)] as const))
  );

  public readonly docs$ = this.docsMap$.selector(d => Array.from(d.values()));

  public readonly trashDocs$ = LiveData.from<DocRecord[]>(
    this.store
      .watchTrashDocIds()
      .pipe(map(ids => ids.map(id => this.getRecord(id)))),
    []
  );

  public readonly nonTrashDocsIds$ = LiveData.from<string[]>(
    this.store.watchNonTrashDocIds(),
    []
  );

  public readonly isReady$ = LiveData.from(
    this.store.watchDocListReady(),
    false
  );

  public doc$(id: string) {
    return this.ids$
      .map(ids => (ids.has(id) ? this.getRecord(id) : undefined))
      .distinctUntilChanged();
  }

  public setPrimaryMode(id: string, mode: DocMode) {
    return this.store.setDocPrimaryModeSetting(id, mode);
  }

  public getPrimaryMode(id: string) {
    return this.store.getDocPrimaryModeSetting(id);
  }

  public togglePrimaryMode(id: string) {
    const mode = (
      this.getPrimaryMode(id) === 'edgeless' ? 'page' : 'edgeless'
    ) as DocMode;
    this.setPrimaryMode(id, mode);
    return this.getPrimaryMode(id);
  }

  public primaryMode$(id: string) {
    return LiveData.from(
      this.store.watchDocPrimaryModeSetting(id),
      this.getPrimaryMode(id)
    );
  }
}
