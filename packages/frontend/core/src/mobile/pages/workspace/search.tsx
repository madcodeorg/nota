import { SidebarIcon, ViewLayersIcon } from '@blocksuite/icons/rc';
import {
  Button,
  IconButton,
  SafeArea,
  startScopedViewTransition,
  useThemeColorV2,
} from '@nota/component';
import { CollectionService } from '@nota/core/modules/collection';
import {
  type QuickSearchItem,
  QuickSearchTagIcon,
} from '@nota/core/modules/quicksearch';
import { TagService } from '@nota/core/modules/tag';
import { UserFriendlyError } from '@nota/error';
import { useI18n } from '@nota/i18n';
import { LiveData, useLiveData, useService, useServices } from '@nota/infra';
import { countFeature } from '@nota/track';
import { bodyEmphasized } from '@toeverything/theme/typography';
import { useCallback, useMemo } from 'react';

import {
  NavigationBackButton,
  SearchInput,
  SearchResLabel,
} from '../../components';
import { searchVTScope } from '../../components/search-input/style.css';
import { useTabletShell } from '../../hooks/use-tablet-layout';
import { MobileSearchService } from '../../modules/search';
import { SearchResults } from '../../views/search/search-results';
import * as styles from '../../views/search/style.css';

const searchInput$ = new LiveData('');

const RecentList = () => {
  const { mobileSearchService, collectionService, tagService } = useServices({
    MobileSearchService,
    CollectionService,
    TagService,
  });
  const recentDocsList = useLiveData(mobileSearchService.recentDocs.items$);
  const collectionMetas = useLiveData(collectionService.collectionMetas$);
  const tags = useLiveData(
    useMemo(
      () =>
        LiveData.computed(get =>
          get(tagService.tagList.tags$).map(tag => ({
            id: tag.id,
            title: get(tag.value$),
            color: get(tag.color$),
          }))
        ),
      [tagService]
    )
  );

  const docs = useMemo(
    () =>
      recentDocsList.map(item => ({
        id: item.payload.docId,
        icon: item.icon,
        title: <SearchResLabel item={item} />,
      })),
    [recentDocsList]
  );

  const collectionList = useMemo(() => {
    return collectionMetas.slice(0, 3).map(item => {
      return {
        id: 'collection:' + item.id,
        source: 'collection',
        label: { title: item.name },
        icon: <ViewLayersIcon />,
        payload: { collectionId: item.id },
      } satisfies QuickSearchItem<'collection', { collectionId: string }>;
    });
  }, [collectionMetas]);

  const tagList = useMemo(() => {
    return [...tags]
      .reverse()
      .slice(0, 3)
      .map(item => {
        return {
          id: 'tag:' + item.id,
          source: 'tag',
          label: { title: item.title },
          icon: <QuickSearchTagIcon color={item.color} />,
          payload: { tagId: item.id },
        } satisfies QuickSearchItem<'tag', { tagId: string }>;
      });
  }, [tags]);

  return (
    <SearchResults
      title="Recent"
      docs={docs}
      collections={collectionList}
      tags={tagList}
    />
  );
};

const WithQueryList = () => {
  const searchService = useService(MobileSearchService);
  const collectionList = useLiveData(searchService.collections.items$);
  const docList = useLiveData(searchService.docs.items$);
  const tagList = useLiveData(searchService.tags.items$);

  const error = useLiveData(searchService.docs.error$);

  const docs = useMemo(
    () =>
      docList
        .filter(item => item.id !== 'search-locally')
        .map(item => ({
          id: item.payload.docId,
          icon: item.icon,
          title: <SearchResLabel item={item} />,
        })),
    [docList]
  );

  return (
    <SearchResults
      title="Search result"
      onDocOpen={() => countFeature('search_result_opened')}
      docs={docs}
      collections={collectionList}
      tags={tagList}
      error={error ? UserFriendlyError.fromAny(error).message : null}
    />
  );
};

export const Component = () => {
  const t = useI18n();
  const { isTablet, sidebarOpen, setSidebarOpen } = useTabletShell();
  useThemeColorV2('layer/background/mobile/primary');
  const searchInput = useLiveData(searchInput$);
  const searchService = useService(MobileSearchService);

  const onSearch = useCallback(
    (v: string) => {
      searchInput$.next(v);
      searchService.recentDocs.query(v);
      searchService.collections.query(v);
      searchService.docs.query(v);
      searchService.tags.query(v);
    },
    [
      searchService.collections,
      searchService.docs,
      searchService.recentDocs,
      searchService.tags,
    ]
  );

  const transitionBack = useCallback(() => {
    startScopedViewTransition(searchVTScope, async () => {
      history.back();
      await new Promise(resolve => setTimeout(resolve, 10));
    });
  }, []);

  return (
    <div className={styles.searchContainer}>
      <SafeArea top>
        <div className={styles.searchHeader} data-testid="search-header">
          {isTablet && !sidebarOpen ? (
            <IconButton
              size={24}
              icon={<SidebarIcon />}
              aria-label="Open sidebar"
              data-testid="tablet-sidebar-expand"
              onClick={() => setSidebarOpen(true)}
            />
          ) : null}
          <SearchInput
            className={styles.searchInput}
            debounce={120}
            autoFocus={!searchInput}
            value={searchInput}
            onInput={onSearch}
            placeholder="Search pages, tags, collections"
          />
          <NavigationBackButton>
            <Button
              variant="plain"
              className={styles.searchCancel}
              onClick={transitionBack}
            >
              <span className={bodyEmphasized}>{t['Cancel']()}</span>
            </Button>
          </NavigationBackButton>
        </div>
      </SafeArea>
      {searchInput ? <WithQueryList /> : <RecentList />}
    </div>
  );
};
