import { Skeleton, usePromptModal } from '@nota/component';
import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import {
  NavigationPanelFavorites,
  NavigationPanelTags,
  NavigationPanelTreeRoot,
} from '@nota/core/desktop/components/navigation-panel';
import { NavigationPanelFolderNode } from '@nota/core/desktop/components/navigation-panel/nodes/folder';
import { type FolderNode, OrganizeService } from '@nota/core/modules/organize';
import { TagService } from '@nota/core/modules/tag';
import { ViewService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { LiveData, useLiveData, useService } from '@nota/infra';
import { track } from '@nota/track';
import {
  CaretRightIcon,
  FolderSimpleIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useMemo, useState } from 'react';

import * as styles from './home-library.css';

const sections = [
  ['folders', 'Folders'],
  ['favorites', 'Favorites'],
  ['tags', 'Tags'],
] as const;

function FolderContents({ folder }: { folder: FolderNode }) {
  const children = useLiveData(folder.sortedChildren$);
  const workspace = useService(WorkspaceService).workspace;
  const { createPage } = usePageHelper(workspace.docCollection);
  const path = useMemo(() => ['home', `folder-${folder.id}`], [folder.id]);
  const addNote = () => {
    const doc = createPage();
    folder.createLink('doc', doc.id, folder.indexAt('before'));
    track.$.navigationPanel.folders.createDoc();
  };

  return (
    <div className={styles.children}>
      <NavigationPanelTreeRoot>
        {children.map(
          child =>
            child.id && (
              <NavigationPanelFolderNode
                key={child.id}
                nodeId={child.id}
                parentPath={path}
                reorderable={false}
                location={{
                  at: 'navigation-panel:organize:folder-node',
                  nodeId: child.id,
                }}
              />
            )
        )}
      </NavigationPanelTreeRoot>
      <button className={styles.addNote} type="button" onClick={addNote}>
        <PlusIcon aria-hidden size={16} /> New note
      </button>
    </div>
  );
}

function FolderRow({ folder }: { folder: FolderNode }) {
  const name = useLiveData(folder.name$);
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className={styles.folder}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.folderIcon}>
          <FolderSimpleIcon aria-hidden size={23} />
        </span>
        <span className={styles.name}>{name || 'Untitled'}</span>
        <CaretRightIcon className={styles.chevron} size={17} aria-hidden />
      </button>
      {open ? <FolderContents folder={folder} /> : null}
    </div>
  );
}

function Folders() {
  const tree = useService(OrganizeService).folderTree;
  const loading = useLiveData(tree.isLoading$);
  // The root can also contain pinned notes, which belong in the sidebar.
  const folders = useLiveData(
    useMemo(
      () =>
        LiveData.computed(get =>
          get(tree.rootFolder.sortedChildren$).filter(
            node => get(node.type$) === 'folder'
          )
        ),
      [tree]
    )
  );
  if (loading) return <Skeleton />;
  if (!folders.length) return <p className={styles.empty}>No folders yet</p>;
  return folders.map(folder => <FolderRow key={folder.id} folder={folder} />);
}

export function HomeLibrary() {
  const view = useService(ViewService).view;
  const location = useLiveData(view.location$);
  const params = new URLSearchParams(location.search);
  const tab = params.get('tab');
  const current = tab === 'tags' || tab === 'favorites' ? tab : 'folders';
  const root = useService(OrganizeService).folderTree.rootFolder;
  const tags = useService(TagService);
  const { openPromptModal } = usePromptModal();
  const action = current === 'tags' ? 'New tag' : 'New folder';

  const select = (section: (typeof sections)[number][0]) => {
    if (section === current) return;
    if (section === 'folders') params.delete('tab');
    else params.set('tab', section);
    view.replace({
      pathname: location.pathname,
      hash: location.hash,
      search: params.size ? '?' + params.toString() : '',
    });
  };

  const create = () => {
    openPromptModal({
      title: action,
      label: current === 'tags' ? 'Tag name' : 'Folder name',
      confirmText: 'Create',
      onConfirm(value) {
        const name = value.trim();
        if (!name) return;
        if (current === 'tags') {
          tags.tagList.createTag(name, tags.randomTagColor());
          track.$.navigationPanel.organize.createOrganizeItem({ type: 'tag' });
        } else {
          root.createFolder(name, root.indexAt('before'));
          track.$.navigationPanel.organize.createOrganizeItem({
            type: 'folder',
          });
        }
      },
    });
  };

  return (
    <section aria-label="Library" className={styles.library}>
      <div className={styles.tabs} role="group" aria-label="Library sections">
        {sections.map(([section, label]) => (
          <button
            key={section}
            type="button"
            className={styles.tab}
            aria-pressed={section === current}
            onClick={() => select(section)}
          >
            {label}
          </button>
        ))}
        {current !== 'favorites' ? (
          <button
            type="button"
            className={styles.add}
            aria-label={action}
            title={action}
            onClick={create}
          >
            <PlusIcon size={20} aria-hidden />
          </button>
        ) : null}
      </div>
      {current === 'folders' ? <Folders /> : null}
      {current === 'favorites' ? <NavigationPanelFavorites embedded /> : null}
      {current === 'tags' ? <NavigationPanelTags embedded /> : null}
    </section>
  );
}
