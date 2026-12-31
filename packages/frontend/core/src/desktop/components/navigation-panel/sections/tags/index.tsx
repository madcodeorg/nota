import { IconButton } from '@nota/component';
import { RenameModal } from '@nota/component/rename-modal';
import { NavigationPanelService } from '@nota/core/modules/navigation-panel';
import { TagService } from '@nota/core/modules/tag';
import { useI18n } from '@nota/i18n';
import { useLiveData, useServices } from '@nota/infra';
import { track } from '@nota/track';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RiPriceTag3Fill, RiPriceTag3Line } from 'react-icons/ri';

import { CollapsibleSection } from '../../layouts/collapsible-section';
import { NavigationPanelTagNode } from '../../nodes/tag';
import { NavigationPanelTreeRoot } from '../../tree';
import { RootEmpty } from './empty';
import * as styles from './styles.css';

export const NavigationPanelTags = ({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) => {
  const { tagService, navigationPanelService } = useServices({
    TagService,
    NavigationPanelService,
  });
  const path = useMemo(() => ['tags'], []);
  const collapsed = useLiveData(navigationPanelService.collapsed$(path));
  const [creating, setCreating] = useState(false);
  const tags = useLiveData(tagService.tagList.tags$);

  const t = useI18n();

  const handleCreateNewTag = useCallback(
    (name: string) => {
      tagService.tagList.createTag(name, tagService.randomTagColor());
      track.$.navigationPanel.organize.createOrganizeItem({ type: 'tag' });
      navigationPanelService.setCollapsed(path, false);
    },
    [navigationPanelService, path, tagService]
  );

  useEffect(() => {
    if (collapsed) setCreating(false);
  }, [collapsed]);

  const handleOpenCreateModal = useCallback(() => {
    setCreating(true);
  }, []);

  const treeContent = (
    <NavigationPanelTreeRoot placeholder={<RootEmpty />}>
      {tags.map(tag => (
        <NavigationPanelTagNode
          key={tag.id}
          tagId={tag.id}
          reorderable={false}
          location={{
            at: 'navigation-panel:tags:list',
          }}
          parentPath={path}
        />
      ))}
    </NavigationPanelTreeRoot>
  );

  if (embedded) {
    return <div data-testid="navigation-panel-tags">{treeContent}</div>;
  }

  return (
    <CollapsibleSection
      path={path}
      testId="navigation-panel-tags"
      headerClassName={styles.draggedOverHighlight}
      title={t['com.affine.rootAppSidebar.tags']()}
      icon={<RiPriceTag3Line />}
      actions={
        <div className={styles.iconContainer}>
          <IconButton
            data-testid="navigation-panel-bar-add-tag-button"
            onClick={handleOpenCreateModal}
            size="16"
            tooltip={t[
              'com.affine.rootAppSidebar.explorer.tag-section-add-tooltip'
            ]()}
          >
            <RiPriceTag3Fill size={16} />
          </IconButton>
          {creating && (
            <RenameModal
              open
              onOpenChange={setCreating}
              onRename={handleCreateNewTag}
              currentName={t['com.affine.rootAppSidebar.tags.new-tag']()}
            />
          )}
        </div>
      }
    >
      {treeContent}
    </CollapsibleSection>
  );
};
