import { FilterMinusIcon, ViewLayersIcon } from '@blocksuite/icons/rc';
import { MenuItem, notify } from '@nota/component';
import type { NodeOperation } from '@nota/core/desktop/components/navigation-panel';
import {
  type Collection,
  CollectionService,
} from '@nota/core/modules/collection';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { NavigationPanelService } from '@nota/core/modules/navigation-panel';
import { ShareDocsListService } from '@nota/core/modules/share-doc';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService, useServices } from '@nota/infra';
import track from '@nota/track';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';

import { AddItemPlaceholder } from '../../layouts/add-item-placeholder';
import { NavigationPanelTreeNode } from '../../tree/node';
import { NavigationPanelDocNode } from '../doc';
import {
  useNavigationPanelCollectionNodeOperations,
  useNavigationPanelCollectionNodeOperationsMenu,
} from './operations';

const CollectionIcon = () => <ViewLayersIcon />;

export const NavigationPanelCollectionNode = memo(
  function NavigationPanelCollectionNode({
    collectionId,
    operations: additionalOperations,
    parentPath,
  }: {
    collectionId: string;
    operations?: NodeOperation[];
    parentPath: string[];
  }) {
    const t = useI18n();
    const { globalContextService, collectionService, workspaceDialogService } =
      useServices({
        GlobalContextService,
        CollectionService,
        WorkspaceDialogService,
      });
    const navigationPanelService = useService(NavigationPanelService);
    const active = useLiveData(
      useMemo(
        () =>
          globalContextService.globalContext.collectionId.$.selector(
            id => id === collectionId
          ),
        [collectionId, globalContextService]
      )
    );
    const path = useMemo(
      () => [...parentPath, `collection-${collectionId}`],
      [parentPath, collectionId]
    );
    const collapsed = useLiveData(
      useMemo(
        () => navigationPanelService.collapsed$(path),
        [navigationPanelService, path]
      )
    );
    const setCollapsed = useCallback(
      (value: boolean) => {
        navigationPanelService.setCollapsed(path, value);
      },
      [navigationPanelService, path]
    );

    const collection = useLiveData(
      useMemo(
        () => collectionService.collection$(collectionId),
        [collectionId, collectionService]
      )
    );
    const name = useLiveData(collection?.name$);

    const handleOpenCollapsed = useCallback(() => {
      setCollapsed(false);
    }, [setCollapsed]);

    const handleEditCollection = useCallback(() => {
      if (!collection) {
        return;
      }
      workspaceDialogService.open('collection-editor', {
        collectionId: collection.id,
      });
    }, [collection, workspaceDialogService]);

    const collectionOperations = useNavigationPanelCollectionNodeOperationsMenu(
      collectionId,
      handleOpenCollapsed,
      handleEditCollection
    );
    const { handleAddDocToCollection } =
      useNavigationPanelCollectionNodeOperations(
        collectionId,
        handleOpenCollapsed,
        handleEditCollection
      );

    const finalOperations = useMemo(() => {
      if (additionalOperations) {
        return [...additionalOperations, ...collectionOperations];
      }
      return collectionOperations;
    }, [additionalOperations, collectionOperations]);

    if (!collection) {
      return null;
    }

    return (
      <NavigationPanelTreeNode
        icon={CollectionIcon}
        name={name || t['Untitled']()}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        to={`/collection/${collection.id}`}
        active={active}
        operations={finalOperations}
        data-testid={`navigation-panel-collection-${collectionId}`}
      >
        <NavigationPanelCollectionNodeChildren
          collection={collection}
          onAddDoc={handleAddDocToCollection}
          path={path}
        />
      </NavigationPanelTreeNode>
    );
  }
);

const NavigationPanelCollectionNodeChildren = ({
  collection,
  onAddDoc,
  path,
}: {
  collection: Collection;
  onAddDoc?: () => void;
  path: string[];
}) => {
  const t = useI18n();
  const { shareDocsListService, collectionService } = useServices({
    ShareDocsListService,
    CollectionService,
  });

  useEffect(() => {
    // TODO(@eyhn): loading & error UI
    shareDocsListService.shareDocs?.revalidate();
  }, [shareDocsListService]);

  const allowList = useLiveData(collection.allowList$);

  const handleRemoveFromAllowList = useCallback(
    (id: string) => {
      track.$.navigationPanel.collections.removeOrganizeItem({ type: 'doc' });
      collectionService.removeDocFromCollection(collection.id, id);
      notify.success({
        message: t['com.affine.collection.removePage.success'](),
      });
    },
    [collection.id, collectionService, t]
  );

  const [filteredDocIds, setFilteredDocIds] = useState<string[]>([]);

  useEffect(() => {
    const subscription = collection.watch().subscribe(docIds => {
      setFilteredDocIds(docIds);
    });

    return () => subscription.unsubscribe();
  }, [collection]);

  return (
    <>
      {filteredDocIds.map(docId => (
        <NavigationPanelDocNode
          key={docId}
          docId={docId}
          parentPath={path}
          operations={
            allowList
              ? [
                  {
                    index: 99,
                    view: (
                      <MenuItem
                        prefixIcon={<FilterMinusIcon />}
                        onClick={() => handleRemoveFromAllowList(docId)}
                      >
                        {t['Remove special filter']()}
                      </MenuItem>
                    ),
                  },
                ]
              : []
          }
        />
      ))}
      <AddItemPlaceholder label={t['New Page']()} onClick={onAddDoc} />
    </>
  );
};
