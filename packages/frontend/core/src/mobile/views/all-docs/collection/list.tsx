import { EmptyCollections } from '@nota/core/components/affine/empty';
import { CollectionService } from '@nota/core/modules/collection';
import { useLiveData, useService } from '@nota/infra';

import { CollectionListItem } from './item';
import { emptyWrap, list } from './styles.css';

export const CollectionList = () => {
  const collectionService = useService(CollectionService);
  const collectionMetas = useLiveData(collectionService.collectionMetas$);

  if (!collectionMetas.length) {
    return (
      <div className={emptyWrap}>
        <EmptyCollections absoluteCenter />
      </div>
    );
  }

  return (
    <ul className={list}>
      {collectionMetas.map(meta => (
        <CollectionListItem key={meta.id} meta={meta} />
      ))}
    </ul>
  );
};
