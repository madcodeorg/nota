import {
  type DropTargetDropEvent,
  type DropTargetOptions,
  useDropTarget,
} from '@nota/component';
import {
  FavoriteService,
  isFavoriteSupportType,
} from '@nota/core/modules/favorite';
import type { AffineDNDData } from '@nota/core/types/dnd';
import { useServices } from '@nota/infra';
import { track } from '@nota/track';
import { useCallback } from 'react';

import type { NavigationPanelTreeNodeDropEffect } from '../../tree';

export const favoriteChildrenDropEffect: NavigationPanelTreeNodeDropEffect =
  data => {
    if (
      data.treeInstruction?.type === 'reorder-above' ||
      data.treeInstruction?.type === 'reorder-below'
    ) {
      if (
        data.source.data.from?.at === 'navigation-panel:favorite:list' &&
        data.source.data.entity?.type &&
        isFavoriteSupportType(data.source.data.entity.type)
      ) {
        return 'move';
      } else if (
        data.source.data.entity?.type &&
        isFavoriteSupportType(data.source.data.entity.type)
      ) {
        return 'link';
      }
    }
    return; // not supported
  };

export const favoriteRootDropEffect: NavigationPanelTreeNodeDropEffect =
  data => {
    const sourceType = data.source.data.entity?.type;
    if (sourceType && isFavoriteSupportType(sourceType)) {
      return 'link';
    }
    return;
  };

export const favoriteRootCanDrop: DropTargetOptions<AffineDNDData>['canDrop'] =
  data => {
    return data.source.data.entity?.type
      ? isFavoriteSupportType(data.source.data.entity.type)
      : false;
  };

export const favoriteChildrenCanDrop: DropTargetOptions<AffineDNDData>['canDrop'] =
  // Same as favoriteRootCanDrop
  data => favoriteRootCanDrop(data);

export function useFavoriteDropTarget(onAdded: () => void) {
  const { favoriteService } = useServices({ FavoriteService });
  const handleDropOnFavoritesTab = useCallback(
    (data: DropTargetDropEvent<AffineDNDData>) => {
      if (
        data.source.data.entity?.type &&
        isFavoriteSupportType(data.source.data.entity.type)
      ) {
        favoriteService.favoriteList.add(
          data.source.data.entity.type,
          data.source.data.entity.id,
          favoriteService.favoriteList.indexAt('before')
        );
        track.$.navigationPanel.organize.toggleFavorite({
          type: data.source.data.entity.type,
          on: true,
        });
        track.$.navigationPanel.favorites.drop({
          type: data.source.data.entity.type,
        });
        onAdded();
      }
    },
    [onAdded, favoriteService.favoriteList]
  );

  return useDropTarget<AffineDNDData>(
    () => ({
      data: {
        at: 'navigation-panel:favorite:root',
      },
      onDrop: handleDropOnFavoritesTab,
      canDrop: favoriteRootCanDrop,
      allowExternal: true,
    }),
    [handleDropOnFavoritesTab]
  );
}
