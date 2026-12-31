import {
  AiIcon,
  MicrophoneIcon,
  NewPageIcon,
  SidebarIcon,
  TodayIcon,
} from '@blocksuite/icons/rc';
import {
  IconButton,
  SafeArea,
  startScopedViewTransition,
} from '@nota/component';
import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { NotaWordmark } from '@nota/core/components/nota-wordmark';
import { useTabletShell } from '@nota/core/mobile/hooks/use-tablet-layout';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { TemplateDocService } from '@nota/core/modules/template-doc';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import track from '@nota/track';
import { GearSixIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useCallback, useEffect, useState } from 'react';

import { searchVTScope } from '../../components/search-input/style.css';
import { WorkspaceSelector } from '../../components/workspace-selector';
import * as styles from './styles.css';

const HomeTopBar = ({
  enableMobileMeetings,
  openMeetings,
  openSetting,
}: {
  enableMobileMeetings: boolean;
  openMeetings: () => void;
  openSetting: () => void;
}) => {
  const { isTablet, sidebarOpen, setSidebarOpen } = useTabletShell();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let rafId = 0;
    let lastTarget: EventTarget | null = null;
    const onScroll = (event: Event) => {
      lastTarget = event.target;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (lastTarget instanceof HTMLElement) {
          // Ignore horizontal-only scrollers.
          if (lastTarget.scrollHeight <= lastTarget.clientHeight) {
            return;
          }
          setScrolled(lastTarget.scrollTop > 8);
          return;
        }
        setScrolled(window.scrollY > 8);
      });
    };
    document.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, []);

  return (
    <SafeArea
      top
      className={styles.stickyTopBar}
      data-scrolled={scrolled}
      data-testid="home-top-bar"
    >
      <div className={styles.topBarInner}>
        <div className={styles.brandWorkspace}>
          {isTablet && !sidebarOpen ? (
            <IconButton
              className={styles.iconButton}
              onClick={() => setSidebarOpen(true)}
              size={24}
              icon={<SidebarIcon />}
              aria-label="Open sidebar"
              data-testid="home-tablet-sidebar-expand"
            />
          ) : null}
          {!isTablet ? (
            <>
              <NotaWordmark width={68} />
              <WorkspaceSelector compact className={styles.workspaceTrigger} />
            </>
          ) : (
            <span style={{ fontSize: 16, fontWeight: 700 }}>Home</span>
          )}
        </div>

        <div className={styles.headerActions}>
          {enableMobileMeetings ? (
            <IconButton
              className={styles.iconButton}
              onClick={openMeetings}
              size={24}
              icon={<MicrophoneIcon />}
              aria-label="Voice & Meetings"
              data-testid="home-meetings-button"
            />
          ) : null}
          {!isTablet || !sidebarOpen ? (
            <IconButton
              className={styles.iconButton}
              onClick={openSetting}
              size={24}
              icon={<GearSixIcon />}
              aria-label="Settings"
              data-testid="settings-button"
            />
          ) : null}
        </div>
      </div>
    </SafeArea>
  );
};

export const HomeHeader = () => {
  const workspaceDialogService = useService(WorkspaceDialogService);
  const featureFlagService = useServiceOptional(FeatureFlagService);
  const enableMobileMeetings = Boolean(
    useLiveData(featureFlagService?.flags.enable_mobile_meetings.$)
  );
  const { isTablet, sidebarOpen } = useTabletShell();
  const workbench = useService(WorkbenchService).workbench;

  const navSearch = useCallback(() => {
    startScopedViewTransition(searchVTScope, () => {
      workbench.open('/search');
    });
  }, [workbench]);

  const openSetting = useCallback(() => {
    workspaceDialogService.open('setting', {
      activeTab: 'appearance',
    });
  }, [workspaceDialogService]);

  const openMeetings = useCallback(() => {
    workbench.open('/meetings');
  }, [workbench]);

  return (
    <>
      <HomeTopBar
        enableMobileMeetings={enableMobileMeetings}
        openMeetings={openMeetings}
        openSetting={openSetting}
      />
      <div className={styles.subHeader}>
        <button type="button" className={styles.search} onClick={navSearch}>
          <MagnifyingGlassIcon size={20} aria-hidden />
          Search notes
        </button>
        {isTablet && !sidebarOpen ? <TabletShortcuts /> : null}
      </div>
    </>
  );
};

const TabletShortcuts = () => {
  const workbench = useService(WorkbenchService).workbench;
  const workspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const templateDocService = useService(TemplateDocService);
  const enablePageTemplate = useLiveData(
    templateDocService.setting.enablePageTemplate$
  );
  const pageTemplateDocId = useLiveData(
    templateDocService.setting.pageTemplateDocId$
  );
  const { createPage } = usePageHelper(workspace.docCollection);

  const openJournals = useCallback(() => {
    workbench.open('/journals');
  }, [workbench]);

  const openAI = useCallback(() => {
    workbench.open('/ai');
  }, [workbench]);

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

  return (
    <div className={styles.quickActionsGrid}>
      <button
        type="button"
        className={clsx(styles.quickActionCard, styles.quickActionPrimary)}
        data-testid="home-quick-new-page"
        onClick={handleNewPage}
      >
        <span className={styles.quickActionIcon}>
          <NewPageIcon />
        </span>
        <span>New note</span>
      </button>
      <button
        type="button"
        className={styles.quickActionCard}
        data-testid="home-quick-journal"
        onClick={openJournals}
      >
        <span className={styles.quickActionIcon}>
          <TodayIcon />
        </span>
        <span>Journal</span>
      </button>
      <button
        type="button"
        className={styles.quickActionCard}
        data-testid="home-quick-ai"
        onClick={openAI}
      >
        <span className={styles.quickActionIcon}>
          <AiIcon />
        </span>
        <span>Nota AI</span>
      </button>
    </div>
  );
};
