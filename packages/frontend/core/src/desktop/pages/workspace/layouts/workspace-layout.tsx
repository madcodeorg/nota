import { uniReactRoot } from '@nota/component';
import { AiLoginRequiredModal } from '@nota/core/components/affine/auth/ai-login-required';
import { useResponsiveSidebar } from '@nota/core/components/hooks/use-responsive-siedebar';
import { SWRConfigProvider } from '@nota/core/components/providers/swr-config-provider';
import { WorkspaceSideEffects } from '@nota/core/components/providers/workspace-side-effects';
import { AIIsland } from '@nota/core/desktop/components/ai-island';
import { AppContainer } from '@nota/core/desktop/components/app-container';
import { DocumentTitle } from '@nota/core/desktop/components/document-title';
import { SyncAppsAnnouncementModal } from '@nota/core/desktop/components/sync-apps-announcement';
import { WhatsNewModal } from '@nota/core/desktop/components/whats-new';
import { WorkspaceDialogs } from '@nota/core/desktop/dialogs';
import { GoogleDriveRecoveryNotice } from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/google-drive-recovery';
import { PeekViewManagerModal } from '@nota/core/modules/peek-view';
import { QuotaCheck } from '@nota/core/modules/quota';
import { WorkbenchService } from '@nota/core/modules/workbench';
import {
  isServerBackedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { LiveData, useLiveData, useService } from '@nota/infra';
import { type PropsWithChildren, useEffect, useMemo, useState } from 'react';

import { WorkspaceSetup } from '../../onboarding/workspace-setup';
import { LocalBackupSideEffect } from '../local-backup-side-effect';
import { LocalPersistenceStatus } from '../local-persistence-status';
import { MeetingSaveSideEffect } from '../meetings/meeting-save-side-effect';
import { ReminderSideEffect } from '../tasks/reminder-side-effect';
import { TaskReminderSideEffect } from '../tasks/task-reminder-side-effect';

// Mount non-critical background side-effects after initial workspace paint
// completes so cold startup and first note render face zero timer/IPC contention.
const DeferredWorkspaceSideEffects = () => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => setReady(true), {
        timeout: 2000,
      });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(() => setReady(true), 250);
    return () => clearTimeout(timer);
  }, []);

  if (!ready) {
    return null;
  }

  return (
    <>
      <MeetingSaveSideEffect />
      <LocalBackupSideEffect />
      <TaskReminderSideEffect />
      <ReminderSideEffect />
    </>
  );
};

export const WorkspaceLayout = function WorkspaceLayout({
  children,
}: PropsWithChildren) {
  const currentWorkspace = useService(WorkspaceService).workspace;
  return (
    <SWRConfigProvider>
      <WorkspaceDialogs />
      <WorkspaceSetup />
      <WhatsNewModal />
      <SyncAppsAnnouncementModal />
      <GoogleDriveRecoveryNotice />

      {/* ---- some side-effect components ---- */}
      {isServerBackedWorkspaceFlavour(currentWorkspace.flavour) ? (
        <QuotaCheck workspaceMeta={currentWorkspace.meta} />
      ) : null}
      <AiLoginRequiredModal />
      <WorkspaceSideEffects />
      <DeferredWorkspaceSideEffects />
      <LocalPersistenceStatus />
      <PeekViewManagerModal />
      <DocumentTitle />

      <WorkspaceLayoutInner>{children}</WorkspaceLayoutInner>
      {/* should show after workspace loaded */}
      {/* FIXME: wait for better ai, <WorkspaceAIOnboarding /> */}
      <AIIsland />
      <uniReactRoot.Root />
    </SWRConfigProvider>
  );
};

/**
 * Wraps the workspace layout main router view
 */
const WorkspaceLayoutUIContainer = ({ children }: PropsWithChildren) => {
  const workbench = useService(WorkbenchService).workbench;
  const currentPath$ = useMemo(
    () =>
      LiveData.computed(get => {
        return get(workbench.basename$) + get(workbench.location$).pathname;
      }),
    [workbench]
  );
  const currentPath = useLiveData(currentPath$);
  useResponsiveSidebar();

  return (
    <AppContainer data-current-path={currentPath}>{children}</AppContainer>
  );
};
const WorkspaceLayoutInner = ({ children }: PropsWithChildren) => {
  return <WorkspaceLayoutUIContainer>{children}</WorkspaceLayoutUIContainer>;
};
