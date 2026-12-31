import {
  AiIcon,
  AllDocsIcon,
  DeleteIcon,
  HomeIcon,
  MicrophoneIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SidebarIcon,
  TodayIcon,
} from '@blocksuite/icons/rc';
import { IconButton, SafeArea } from '@nota/component';
import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { NotaWordmark } from '@nota/core/components/nota-wordmark';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { TemplateDocService } from '@nota/core/modules/template-doc';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import track from '@nota/track';
import { type ComponentType, useMemo } from 'react';

import { useTabletShell } from '../../hooks/use-tablet-layout';
import { HomeHub } from '../../views/home-hub';
import { WorkspaceSelector } from '../workspace-selector';
import * as styles from './styles.css';

interface SidebarNavItem {
  id: string;
  label: string;
  to: string;
  Icon: ComponentType;
}

const NAV_ITEMS: SidebarNavItem[] = [
  { id: 'home', label: 'Home', to: '/home', Icon: HomeIcon },
  { id: 'all', label: 'All Pages', to: '/all', Icon: AllDocsIcon },
  { id: 'search', label: 'Search', to: '/search', Icon: SearchIcon },
  { id: 'journals', label: 'Journals', to: '/journals', Icon: TodayIcon },
  { id: 'ai', label: 'Nota AI', to: '/ai', Icon: AiIcon },
  {
    id: 'meetings',
    label: 'Voice & Meetings',
    to: '/meetings',
    Icon: MicrophoneIcon,
  },
  { id: 'trash', label: 'Trash', to: '/trash', Icon: DeleteIcon },
];

export const TabletSidebar = () => {
  const { isTablet, sidebarOpen, setSidebarOpen } = useTabletShell();
  const workbench = useService(WorkbenchService).workbench;
  const location = useLiveData(workbench.location$);
  const workspaceDialogService = useService(WorkspaceDialogService);
  const workspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const featureFlagService = useServiceOptional(FeatureFlagService);
  const enableMobileMeetings = Boolean(
    useLiveData(featureFlagService?.flags.enable_mobile_meetings.$)
  );
  const visibleNavItems = useMemo(
    () =>
      enableMobileMeetings
        ? NAV_ITEMS
        : NAV_ITEMS.filter(item => item.id !== 'meetings'),
    [enableMobileMeetings]
  );
  const templateDocService = useService(TemplateDocService);
  const enablePageTemplate = useLiveData(
    templateDocService.setting.enablePageTemplate$
  );
  const pageTemplateDocId = useLiveData(
    templateDocService.setting.pageTemplateDocId$
  );
  const { createPage } = usePageHelper(workspace.docCollection);

  const handleNewPage = useAsyncCallback(async () => {
    if (enablePageTemplate && pageTemplateDocId) {
      const docId = await docsService.duplicateFromTemplate(pageTemplateDocId);
      workbench.openDoc(docId);
    } else {
      const doc = createPage(undefined, { show: false });
      workbench.openDoc(doc.id);
    }
    track.$.navigationPanel.$.createDoc();
  }, [
    createPage,
    docsService,
    enablePageTemplate,
    pageTemplateDocId,
    workbench,
  ]);

  if (!isTablet || !sidebarOpen) {
    return null;
  }

  return (
    <aside
      className={styles.sidebar}
      aria-label="Workspace sidebar"
      data-testid="tablet-sidebar"
    >
      <SafeArea top>
        <div className={styles.topBar}>
          <NotaWordmark width={72} />
          <div className={styles.topActions}>
            <IconButton
              size={24}
              icon={<SettingsIcon />}
              aria-label="Settings"
              data-testid="tablet-sidebar-settings"
              onClick={() =>
                workspaceDialogService.open('setting', {
                  activeTab: 'appearance',
                })
              }
            />
            <IconButton
              size={24}
              icon={<SidebarIcon />}
              aria-label="Collapse sidebar"
              data-testid="tablet-sidebar-collapse"
              onClick={() => setSidebarOpen(false)}
            />
          </div>
        </div>
      </SafeArea>

      <div className={styles.selectorWrap}>
        <WorkspaceSelector />
      </div>

      <nav className={styles.navSection} aria-label="Workspace navigation">
        {visibleNavItems.map(item => {
          const active =
            location.pathname === item.to ||
            (item.to === '/journals' &&
              location.pathname.startsWith('/journals'));
          return (
            <button
              key={item.id}
              type="button"
              className={styles.navItem}
              data-active={active}
              data-testid={`tablet-nav-${item.id}`}
              onClick={() => workbench.open(item.to)}
            >
              <span className={styles.navIcon}>
                <item.Icon />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className={styles.treeScroll}>
        <HomeHub compact />
      </div>

      <SafeArea bottom>
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.newPageBtn}
            data-testid="tablet-new-page"
            onClick={handleNewPage}
          >
            <PlusIcon />
            <span>New Page</span>
          </button>
        </div>
      </SafeArea>
    </aside>
  );
};
