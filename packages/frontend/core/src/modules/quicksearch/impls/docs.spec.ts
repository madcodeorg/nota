import { ServerFeature } from '@nota/graphql';
import { Framework, LiveData } from '@nota/infra';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';

import type { DocsSearchService } from '../../docs-search';
import { DocsQuickSearchSession } from './docs';

function setup(flavour = 'local', serverIndexer = false) {
  const features = serverIndexer ? [ServerFeature.Indexer] : [];
  const search = vi.fn<DocsSearchService['search$']>(() => of([]));
  const dependencies = [
    { workspace: { flavour } },
    { server: { config$: new LiveData({ features }) } },
    {
      indexerState$: new LiveData({ completed: true }),
      // eslint-disable-next-line rxjs/finnish -- mirrors DocsSearchService.search$
      search$: search,
    },
    {
      list: {
        // eslint-disable-next-line rxjs/finnish -- mirrors DocRecordList.doc$
        doc$: (id: string) => new LiveData({ id }),
      },
    },
    { getDocDisplayMeta: () => ({ title: 'Note' }) },
    { flags: { enable_battery_save_mode: { value: false } } },
  ] as unknown as ConstructorParameters<typeof DocsQuickSearchSession>;
  const framework = new Framework();
  framework.entity(
    DocsQuickSearchSession,
    () => new DocsQuickSearchSession(...dependencies)
  );
  const session = framework.provider().createEntity(DocsQuickSearchSession);
  onTestFinished(() => session.dispose());
  return { search, session };
}

afterEach(() => {
  vi.useRealTimers();
});

test.each(['local', 'google-drive', 'nota-sync', 'cloud'])(
  'searches %s immediately when using the local index',
  flavour => {
    const { search, session } = setup(flavour);
    session.query('note');
    expect(search).toHaveBeenCalledExactlyOnceWith('note', 'local');
  }
);

test('typing and clearing cancel outstanding results', () => {
  const { search, session } = setup();
  const first$ = new Subject<never[]>();
  const second$ = new Subject<never[]>();
  search.mockReturnValueOnce(first$).mockReturnValueOnce(second$);
  session.query('n');
  expect(first$.observed).toBe(true);
  session.query('no');
  expect(first$.observed).toBe(false);
  expect(second$.observed).toBe(true);
  session.query('');
  expect(second$.observed).toBe(false);
  expect(session.items$.value).toEqual([]);
  expect(session.isLoading$.value).toBe(false);
});

test('paces server searches and cancels queued work on local override', () => {
  vi.useFakeTimers();
  const { search, session } = setup('cloud', true);
  const hit = { docId: 'a', title: 'Note', score: 1 };
  search.mockReturnValue(of([hit]));
  session.query('n');
  vi.advanceTimersByTime(300);
  session.query('no');
  vi.advanceTimersByTime(199);
  expect(search).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(search).toHaveBeenCalledExactlyOnceWith('no', 'remote');
  expect(session.items$.value.map(item => item.id)).toEqual([
    'doc:a',
    'search-locally',
  ]);
  session.query('note');
  session.searchLocallyItem.beforeSubmit?.();
  expect(search).toHaveBeenLastCalledWith('note', 'local');
  vi.advanceTimersByTime(500);
  expect(search).toHaveBeenCalledTimes(2);
});

test('clearing cancels a scheduled server search', () => {
  vi.useFakeTimers();
  const { search, session } = setup('cloud', true);
  session.query('n');
  session.query('');
  vi.advanceTimersByTime(500);
  expect(search).not.toHaveBeenCalled();
});

test.each(['empty', 'error'])('falls back for %s server results', outcome => {
  vi.useFakeTimers();
  const { search, session } = setup('cloud', true);
  if (outcome === 'error') {
    search.mockReturnValueOnce(throwError(() => new Error('offline')));
  }
  session.query('note');
  vi.advanceTimersByTime(500);
  expect(search.mock.calls).toEqual([
    ['note', 'remote'],
    ['note', 'local'],
  ]);
  expect(session.error$.value).toBeNull();
});
