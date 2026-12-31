import { Tooltip, usePromptModal } from '@nota/component';
import { RenameModal } from '@nota/component/rename-modal';
import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import type { AppSidebarTab } from '@nota/core/modules/app-sidebar/entities/app-sidebar';
import { AppSidebarService } from '@nota/core/modules/app-sidebar/services/app-sidebar';
import { CollectionService } from '@nota/core/modules/collection';
import { FavoriteService } from '@nota/core/modules/favorite';
import { OrganizeService } from '@nota/core/modules/organize';
import { TagService } from '@nota/core/modules/tag';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { inferOpenMode } from '@nota/core/utils';
import { useI18n } from '@nota/i18n';
import { useLiveData, useServices } from '@nota/infra';
import { track } from '@nota/track';
import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import { RiAddLine, RiStackLine } from 'react-icons/ri';

import { NavigationPanelCollections } from '../sections/collections';
import { NavigationPanelFavorites } from '../sections/favorites';
import {
  favoriteRootDropEffect,
  useFavoriteDropTarget,
} from '../sections/favorites/dnd';
import { NavigationPanelOrganize } from '../sections/organize';
import { NavigationPanelTags } from '../sections/tags';
import { DropEffect } from '../tree';
import * as styles from './styles.css';

export const NavigationPanelTabs = () => {
  const t = useI18n();
  const {
    appSidebarService,
    organizeService,
    favoriteService,
    tagService,
    collectionService,
    workspaceService,
    workbenchService,
  } = useServices({
    AppSidebarService,
    OrganizeService,
    FavoriteService,
    TagService,
    CollectionService,
    WorkspaceService,
    WorkbenchService,
  });

  const appSidebar = appSidebarService.sidebar;
  const activeTab = useLiveData(appSidebar.activeTab$);

  const rootFolder = organizeService.folderTree.rootFolder;
  const folders = useLiveData(rootFolder.sortedChildren$);
  const favorites = useLiveData(favoriteService.favoriteList.sortedList$);
  const tags = useLiveData(tagService.tagList.tags$);
  const collections = useLiveData(collectionService.collections$);

  const [newFolderId, setNewFolderId] = useState<string | null>(null);
  const [creatingTag, setCreatingTag] = useState(false);

  const { createPage } = usePageHelper(
    workspaceService.workspace.docCollection
  );
  const { openPromptModal } = usePromptModal();

  useEffect(() => {
    if (activeTab !== 'folders') {
      setNewFolderId(null);
    }
    if (activeTab !== 'tags') {
      setCreatingTag(false);
    }
  }, [activeTab]);

  const handleSelectTab = useCallback(
    (tab: AppSidebarTab) => {
      appSidebar.setActiveTab(tab);
    },
    [appSidebar]
  );

  const showFavorites = useCallback(
    () => appSidebar.setActiveTab('favorites'),
    [appSidebar]
  );
  const {
    dropTargetRef: favoritesTabDropRef,
    draggedOverDraggable: favoritesDraggedOver,
    draggedOverPosition: favoritesDraggedPosition,
  } = useFavoriteDropTarget(showFavorites);

  const handleCreateTag = useCallback(
    (name: string) => {
      tagService.tagList.createTag(name, tagService.randomTagColor());
      track.$.navigationPanel.organize.createOrganizeItem({ type: 'tag' });
    },
    [tagService]
  );

  const handleCreate = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      if (activeTab === 'folders') {
        const createdId = rootFolder.createFolder(
          'New Folder',
          rootFolder.indexAt('before')
        );
        track.$.navigationPanel.organize.createOrganizeItem({
          type: 'folder',
        });
        setNewFolderId(createdId);
        return;
      }

      if (activeTab === 'favorites') {
        const newDoc = createPage(undefined, { at: inferOpenMode(e) });
        favoriteService.favoriteList.add(
          'doc',
          newDoc.id,
          favoriteService.favoriteList.indexAt('before')
        );
        return;
      }

      if (activeTab === 'tags') {
        setCreatingTag(true);
        return;
      }

      openPromptModal({
        title: t['com.affine.editCollection.saveCollection'](),
        label: t['com.affine.editCollectionName.name'](),
        inputOptions: {
          placeholder: t['com.affine.editCollectionName.name.placeholder'](),
        },
        children: (
          <div className={styles.createTips}>
            {t['com.affine.editCollectionName.createTips']()}
          </div>
        ),
        confirmText: t['com.affine.editCollection.save'](),
        cancelText: t['com.affine.editCollection.button.cancel'](),
        confirmButtonOptions: {
          variant: 'primary',
        },
        onConfirm(name) {
          const id = collectionService.createCollection({ name });
          track.$.navigationPanel.organize.createOrganizeItem({
            type: 'collection',
          });
          workbenchService.workbench.openCollection(id);
        },
      });
    },
    [
      activeTab,
      collectionService,
      createPage,
      favoriteService.favoriteList,
      openPromptModal,
      rootFolder,
      t,
      workbenchService.workbench,
    ]
  );

  const addActionTooltip =
    activeTab === 'folders'
      ? t['com.affine.rootAppSidebar.explorer.organize-section-add-tooltip']()
      : activeTab === 'favorites'
        ? t['com.affine.rootAppSidebar.explorer.fav-section-add-tooltip']()
        : activeTab === 'tags'
          ? t['com.affine.rootAppSidebar.explorer.tag-section-add-tooltip']()
          : t[
              'com.affine.rootAppSidebar.explorer.collection-section-add-tooltip'
            ]();

  const addButtonTestId =
    activeTab === 'folders'
      ? 'navigation-panel-bar-add-organize-button'
      : activeTab === 'favorites'
        ? 'navigation-panel-bar-add-favorite-button'
        : activeTab === 'tags'
          ? 'navigation-panel-bar-add-tag-button'
          : 'navigation-panel-bar-add-collection-button';

  const collectionsCount = collections.size;

  return (
    <div className={styles.root} data-testid="navigation-panel-tabs">
      <div className={styles.segmentRow}>
        <div
          className={styles.segmentTrack}
          role="tablist"
          aria-label="Sidebar sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'folders'}
            data-active={activeTab === 'folders'}
            data-testid="sidebar-nav-tab-folders"
            className={styles.segmentButton}
            onClick={() => handleSelectTab('folders')}
          >
            <span className={styles.segmentLabel}>Folders</span>
            {folders.length > 0 ? (
              <span className={styles.segmentCount}>{folders.length}</span>
            ) : null}
          </button>

          <button
            ref={favoritesTabDropRef}
            type="button"
            role="tab"
            aria-selected={activeTab === 'favorites'}
            data-active={activeTab === 'favorites'}
            data-dragged-over={Boolean(favoritesDraggedOver)}
            data-testid="sidebar-nav-tab-favorites"
            className={styles.segmentButton}
            onClick={() => handleSelectTab('favorites')}
          >
            <span className={styles.segmentLabel}>
              {t['com.affine.rootAppSidebar.favorites']()}
            </span>
            {favorites.length > 0 ? (
              <span className={styles.segmentCount}>{favorites.length}</span>
            ) : null}
            {favoritesDraggedOver ? (
              <DropEffect
                position={favoritesDraggedPosition}
                dropEffect={favoriteRootDropEffect({
                  source: favoritesDraggedOver,
                  treeInstruction: null,
                })}
              />
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tags'}
            data-active={activeTab === 'tags'}
            data-testid="sidebar-nav-tab-tags"
            className={styles.segmentButton}
            onClick={() => handleSelectTab('tags')}
          >
            <span className={styles.segmentLabel}>
              {t['com.affine.rootAppSidebar.tags']()}
            </span>
            {tags.length > 0 ? (
              <span className={styles.segmentCount}>{tags.length}</span>
            ) : null}
          </button>

          <Tooltip
            content={t['com.affine.rootAppSidebar.collections']()}
            side="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-label={t['com.affine.rootAppSidebar.collections']()}
              aria-selected={activeTab === 'collections'}
              data-active={activeTab === 'collections'}
              data-testid="sidebar-nav-tab-collections"
              className={styles.iconSegmentButton}
              onClick={() => handleSelectTab('collections')}
            >
              <RiStackLine size={14} aria-hidden />
              {collectionsCount > 0 ? (
                <span className={styles.segmentCount}>{collectionsCount}</span>
              ) : null}
            </button>
          </Tooltip>
        </div>

        <Tooltip content={addActionTooltip} side="bottom">
          <button
            type="button"
            className={styles.addButton}
            aria-label={addActionTooltip}
            data-testid={addButtonTestId}
            onClick={handleCreate}
            onAuxClick={activeTab === 'favorites' ? handleCreate : undefined}
          >
            <RiAddLine size={16} aria-hidden />
          </button>
        </Tooltip>
      </div>

      {creatingTag ? (
        <RenameModal
          open
          onOpenChange={setCreatingTag}
          onRename={handleCreateTag}
          currentName={t['com.affine.rootAppSidebar.tags.new-tag']()}
        />
      ) : null}

      <div className={styles.panelContent} role="tabpanel">
        {activeTab === 'folders' ? (
          <NavigationPanelOrganize embedded renamingFolderId={newFolderId} />
        ) : activeTab === 'favorites' ? (
          <NavigationPanelFavorites embedded />
        ) : activeTab === 'tags' ? (
          <NavigationPanelTags embedded />
        ) : (
          <NavigationPanelCollections embedded />
        )}
      </div>
    </div>
  );
};
