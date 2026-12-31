import { Skeleton } from '@nota/component';
import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import { NavigationPanelTreeRoot } from '@nota/core/desktop/components/navigation-panel';
import { FavoriteService } from '@nota/core/modules/favorite';
import { OrganizeService } from '@nota/core/modules/organize';
import { TagService } from '@nota/core/modules/tag';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useServices } from '@nota/infra';
import { track } from '@nota/track';
import { PlusIcon } from '@phosphor-icons/react';
import { useCallback, useMemo, useState } from 'react';

import { NavigationPanelFolderNode } from '../../components/navigation/nodes/folder';
import {
  FolderCreateTip,
  FolderRenameDialog,
} from '../../components/navigation/nodes/folder/dialog';
import { NavigationPanelTagNode } from '../../components/navigation/nodes/tag';
import { TagRenameDialog } from '../../components/navigation/nodes/tag/dialog';
import { FavoriteNode } from '../../components/navigation/sections/favorites';
import { TagDesc } from '../../components/navigation/sections/tags';
import * as styles from './styles.css';

const tabs = [
  { id: 'folders', label: 'Folders' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'tags', label: 'Tags' },
] as const;
type WorkspaceTab = (typeof tabs)[number]['id'];

export const HomeHub = ({ compact = false }: { compact?: boolean }) => {
  const { organizeService, favoriteService, tagService, workspaceService } =
    useServices({
      OrganizeService,
      FavoriteService,
      TagService,
      WorkspaceService,
    });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('folders');
  const [showNewFolderDialog, setShowNewFolderDialog] = useState(false);
  const [showNewTagDialog, setShowNewTagDialog] = useState(false);

  const folderPath = useMemo(() => ['organize'], []);
  const favoritePath = useMemo(() => ['favorites'], []);
  const tagPath = useMemo(() => ['tags'], []);

  const rootFolder = organizeService.folderTree.rootFolder;
  const folders = useLiveData(rootFolder.sortedChildren$);
  const foldersLoading = useLiveData(organizeService.folderTree.isLoading$);

  const favorites = useLiveData(favoriteService.favoriteList.sortedList$);
  const favoritesLoading = useLiveData(favoriteService.favoriteList.isLoading$);

  const tags = useLiveData(tagService.tagList.tags$);

  const { createPage } = usePageHelper(
    workspaceService.workspace.docCollection
  );

  const handleCreateFolder = useCallback(
    (name: string) => {
      const id = rootFolder.createFolder(name, rootFolder.indexAt('before'));
      track.$.navigationPanel.organize.createOrganizeItem({ type: 'folder' });
      return id;
    },
    [rootFolder]
  );

  const handleCreateTag = useCallback(
    (name: string, color: string) => {
      setShowNewTagDialog(false);
      tagService.tagList.createTag(name, color);
      track.$.navigationPanel.organize.createOrganizeItem({ type: 'tag' });
    },
    [tagService]
  );

  const handleAddAction = useCallback(() => {
    if (activeTab === 'folders') {
      setShowNewFolderDialog(true);
      return;
    }
    if (activeTab === 'tags') {
      setShowNewTagDialog(true);
      return;
    }
    const newDoc = createPage();
    favoriteService.favoriteList.add(
      'doc',
      newDoc.id,
      favoriteService.favoriteList.indexAt('before')
    );
  }, [activeTab, createPage, favoriteService.favoriteList]);

  const addAriaLabel =
    activeTab === 'folders'
      ? 'New folder'
      : activeTab === 'tags'
        ? 'New tag'
        : 'New favorite page';

  return (
    <div
      className={compact ? styles.compactRoot : styles.root}
      data-testid={compact ? 'sidebar-workspace-hub' : 'home-workspace-hub'}
    >
      <div className={styles.segmentRow}>
        <div
          className={styles.segmentTrack}
          role="tablist"
          aria-label="Workspace"
        >
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              data-testid={`home-tab-${id}`}
              className={styles.segmentButton}
              onClick={() => setActiveTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {compact || activeTab !== 'favorites' ? (
          <button
            type="button"
            className={styles.addButton}
            aria-label={addAriaLabel}
            data-testid="home-segment-add"
            onClick={handleAddAction}
          >
            <PlusIcon aria-hidden />
          </button>
        ) : null}
      </div>

      <div
        className={styles.panelContent}
        role="tabpanel"
        aria-label={activeTab}
      >
        {activeTab === 'folders' ? (
          foldersLoading ? (
            <Skeleton />
          ) : folders.length > 0 ? (
            <NavigationPanelTreeRoot>
              {folders.map(child => (
                <NavigationPanelFolderNode
                  key={child.id}
                  nodeId={child.id as string}
                  parentPath={folderPath}
                />
              ))}
            </NavigationPanelTreeRoot>
          ) : (
            <div className={styles.emptyHint}>No folders yet.</div>
          )
        ) : null}

        {activeTab === 'favorites' ? (
          favoritesLoading ? (
            <Skeleton />
          ) : favorites.length > 0 ? (
            <NavigationPanelTreeRoot>
              {favorites.map(favorite => (
                <FavoriteNode
                  key={favorite.id}
                  favorite={favorite}
                  parentPath={favoritePath}
                />
              ))}
            </NavigationPanelTreeRoot>
          ) : (
            <div className={styles.emptyHint}>No favorites yet.</div>
          )
        ) : null}

        {activeTab === 'tags' ? (
          tags.length > 0 ? (
            <NavigationPanelTreeRoot>
              {tags.map(tag => (
                <NavigationPanelTagNode
                  key={tag.id}
                  tagId={tag.id}
                  parentPath={tagPath}
                />
              ))}
            </NavigationPanelTreeRoot>
          ) : (
            <div className={styles.emptyHint}>No tags yet.</div>
          )
        ) : null}
      </div>

      {showNewFolderDialog ? (
        <FolderRenameDialog
          open={showNewFolderDialog}
          onConfirm={handleCreateFolder}
          onOpenChange={setShowNewFolderDialog}
          descRenderer={FolderCreateTip}
        />
      ) : null}

      {showNewTagDialog ? (
        <TagRenameDialog
          open={showNewTagDialog}
          onOpenChange={setShowNewTagDialog}
          onConfirm={handleCreateTag}
          enableAnimation
          descRenderer={TagDesc}
        />
      ) : null}
    </div>
  );
};
