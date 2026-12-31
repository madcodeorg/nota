import { Framework } from '@nota/infra';
import { BehaviorSubject, NEVER } from 'rxjs';
import { expect, test, vi } from 'vitest';

import { DocPropertiesStore } from '../stores/doc-properties';
import { DocsStore } from '../stores/docs';
import { DocRecord } from './record';
import { DocRecordList } from './record-list';

test('loads only requested records and keeps their identity across list changes', () => {
  const ids$ = new BehaviorSubject(['a', 'b']);
  const trash$ = new BehaviorSubject<string[]>([]);
  const watchDocMeta = vi.fn(() => NEVER);
  const framework = new Framework();
  framework.addValue(DocsStore, {
    watchDocIds: () => ids$,
    watchTrashDocIds: () => trash$,
    watchNonTrashDocIds: () => NEVER,
    watchDocListReady: () => NEVER,
    watchDocPrimaryModeSetting: () => NEVER,
    watchDocMeta,
  } as unknown as DocsStore);
  framework.addValue(DocPropertiesStore, {
    watchDocProperties: () => NEVER,
  } as unknown as DocPropertiesStore);
  framework.entity(DocRecord, [DocsStore, DocPropertiesStore]);
  framework.entity(DocRecordList, [DocsStore]);
  const list = framework.provider().createEntity(DocRecordList);
  const observed: (DocRecord | undefined)[] = [];
  const subscription = list.doc$('b').subscribe(doc => observed.push(doc));
  try {
    const record = observed[0];
    expect(record?.id).toBe('b');
    expect(list.doc$('missing').value).toBeUndefined();
    expect(watchDocMeta).toHaveBeenCalledExactlyOnceWith('b');
    ids$.next(['b', 'c']);
    trash$.next(['b']);
    expect(list.trashDocs$.value[0]).toBe(record);
    expect(list.docsMap$.value.get('b')).toBe(record);
    expect(list.docs$.value.map(doc => doc.id)).toEqual(['b', 'c']);
    ids$.next(['c']);
    expect(list.docsMap$.value.has('b')).toBe(false);
    ids$.next(['c', 'b']);
    expect(list.docs$.value.map(doc => doc.id)).toEqual(['c', 'b']);
    expect(observed).toEqual([record, undefined, record]);
    expect(observed.at(-1)).toBe(record);
  } finally {
    subscription.unsubscribe();
    list.dispose();
  }
});
