import { ViewLayersIcon } from '@blocksuite/icons/rc';
import { Wrapper } from '@nota/component';
import {
  EmptyCollectionDetail,
  EmptyDocs,
} from '@nota/core/components/affine/empty';
import {
  createDocExplorerContext,
  DocExplorerContext,
} from '@nota/core/components/explorer/context';
import { DocsExplorer } from '@nota/core/components/explorer/docs-view/docs-list';
import { Page } from '@nota/core/mobile/components/page';
import { PageHeader } from '@nota/core/mobile/components/page-header';
import type { Collection } from '@nota/core/modules/collection';
import { useLiveData } from '@nota/infra';
import { useEffect, useState } from 'react';

import { useDocTouchStart } from '../../../utils/preload-doc';
import * as styles from './detail.css';

export const DetailHeader = ({ collection }: { collection: Collection }) => {
  const name = useLiveData(collection.name$);
  return (
    <PageHeader className={styles.header} back>
      <div className={styles.headerContent}>
        <ViewLayersIcon className={styles.headerIcon} />
        {name}
      </div>
    </PageHeader>
  );
};

const CollectionDocs = ({ collection }: { collection: Collection }) => {
  const [explorerContextValue] = useState(() =>
    createDocExplorerContext({
      quickFavorite: true,
      displayProperties: ['createdAt', 'updatedAt', 'tags'],
      view: 'masonry',
      showDragHandle: false,
      groupBy: undefined,
      orderBy: undefined,
    })
  );
  const groups = useLiveData(explorerContextValue.groups$);

  const isEmpty =
    groups.length === 0 ||
    (groups.length && groups.every(group => !group.items.length));

  useEffect(() => {
    const subscription = collection.watch().subscribe({
      next: result => {
        explorerContextValue.groups$.next([
          {
            key: 'collection',
            items: result,
          },
        ]);
      },
      error: console.error,
    });
    return () => subscription.unsubscribe();
  }, [collection, explorerContextValue.groups$]);

  if (isEmpty) {
    return (
      <>
        <EmptyDocs absoluteCenter />
        <Wrapper height={0} flexGrow={1} />
      </>
    );
  }

  return (
    <DocExplorerContext.Provider value={explorerContextValue}>
      <DocsExplorer masonryItemWidthMin={150} />
    </DocExplorerContext.Provider>
  );
};

export const CollectionDetail = ({
  collection,
}: {
  collection: Collection;
}) => {
  const onTouchStart = useDocTouchStart();
  const info = useLiveData(collection.info$);
  if (info.allowList.length === 0 && info.rules.filters.length === 0) {
    return (
      <Page
        onTouchStartCapture={onTouchStart}
        header={<DetailHeader collection={collection} />}
      >
        <div style={{ flexGrow: 1 }}>
          <EmptyCollectionDetail collection={collection} absoluteCenter />
        </div>
      </Page>
    );
  }

  return (
    <Page
      onTouchStartCapture={onTouchStart}
      header={<DetailHeader collection={collection} />}
    >
      <CollectionDocs collection={collection} />
    </Page>
  );
};
