import { CollectionService } from '@nota/core/modules/collection';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { useLiveData, useServices } from '@nota/infra';
import { useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';

import { CollectionDetail } from '../../../views/all-docs/collection';

export const Component = () => {
  const { collectionService, globalContextService } = useServices({
    CollectionService,
    GlobalContextService,
  });

  const globalContext = globalContextService.globalContext;
  const params = useParams();
  const collectionId = params.collectionId;
  const collection = useLiveData(
    useMemo(
      () => (collectionId ? collectionService.collection$(collectionId) : null),
      [collectionId, collectionService]
    )
  );

  useEffect(() => {
    if (collection) {
      globalContext.collectionId.set(collection.id);
      globalContext.isCollection.set(true);

      return () => {
        globalContext.collectionId.set(null);
        globalContext.isCollection.set(false);
      };
    }
    return;
  }, [collection, globalContext]);

  if (!collection) {
    // TODO: implement 404 page
    return <div></div>;
  }

  return <CollectionDetail collection={collection} />;
};
