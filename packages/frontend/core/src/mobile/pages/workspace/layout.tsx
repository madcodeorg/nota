import { uniReactRoot } from '@nota/component';
import { AffineErrorBoundary } from '@nota/core/components/affine/affine-error-boundary';
import { SWRConfigProvider } from '@nota/core/components/providers/swr-config-provider';
import { WorkspaceSideEffects } from '@nota/core/components/providers/workspace-side-effects';
import {
  DefaultServerService,
  WorkspaceServerService,
} from '@nota/core/modules/cloud';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { PeekViewManagerModal } from '@nota/core/modules/peek-view';
import type {
  Workspace,
  WorkspaceMetadata,
} from '@nota/core/modules/workspace';
import { WorkspacesService } from '@nota/core/modules/workspace';
import {
  FrameworkScope,
  LiveData,
  useLiveData,
  useServices,
} from '@nota/infra';
import {
  lazy,
  type PropsWithChildren,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { map } from 'rxjs';

import { AppFallback } from '../../components/app-fallback';
import { hasSeenMobileSetup } from '../../components/mobile-setup-sheet/state';
import { WorkspaceDialogs } from '../../dialogs';
import { MobileAppContext } from '../../modules/native-app';
import { SyncLoading } from './sync-loading';

const MobileSetupModal = lazy(() =>
  import('../../components/mobile-setup-sheet').then(m => ({
    default: m.MobileSetupModal,
  }))
);
const GoogleDriveRecoveryNotice = lazy(() =>
  import('@nota/core/desktop/dialogs/setting/workspace-setting/storage/google-drive-recovery').then(
    m => ({
      default: m.GoogleDriveRecoveryNotice,
    })
  )
);
const LocalPersistenceStatus = lazy(() =>
  import('@nota/core/desktop/pages/workspace/local-persistence-status').then(
    m => ({
      default: m.LocalPersistenceStatus,
    })
  )
);

// TODO(@forehalo): reuse the global context with [core/electron]
declare global {
  /**
   * @internal debug only
   */
  // oxlint-disable-next-line no-var
  var currentWorkspace: Workspace | undefined;
  // oxlint-disable-next-line no-var
  var exportWorkspaceSnapshot: (docs?: string[]) => Promise<void>;
  // oxlint-disable-next-line no-var
  var importWorkspaceSnapshot: () => Promise<void>;
  interface WindowEventMap {
    'affine:workspace:change': CustomEvent<{ id: string }>;
  }
}

export const WorkspaceLayout = ({
  meta,
  children,
}: PropsWithChildren<{ meta: WorkspaceMetadata }>) => {
  // todo: reduce code duplication with packages\frontend\core\src\pages\workspace\index.tsx
  const { workspacesService, globalContextService, defaultServerService } =
    useServices({
      WorkspacesService,
      GlobalContextService,
      DefaultServerService,
    });

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const workspaceServer = workspace?.scope.get(WorkspaceServerService)?.server;

  useLayoutEffect(() => {
    const ref = workspacesService.open({ metadata: meta });
    setWorkspace(ref.workspace);
    return () => {
      ref.dispose();
    };
  }, [meta, workspacesService]);

  useEffect(() => {
    if (workspace) {
      // for debug purpose
      window.currentWorkspace = workspace ?? undefined;
      window.dispatchEvent(
        new CustomEvent('affine:workspace:change', {
          detail: {
            id: workspace.id,
          },
        })
      );
      localStorage.setItem('last_workspace_id', workspace.id);
      globalContextService.globalContext.workspaceId.set(workspace.id);
      if (workspaceServer) {
        globalContextService.globalContext.serverId.set(workspaceServer.id);
      }
      globalContextService.globalContext.workspaceFlavour.set(
        workspace.flavour
      );
      return () => {
        window.currentWorkspace = undefined;
        globalContextService.globalContext.workspaceId.set(null);
        if (workspaceServer) {
          globalContextService.globalContext.serverId.set(
            defaultServerService.server.id
          );
        }
        globalContextService.globalContext.workspaceFlavour.set(null);
      };
    }
    return;
  }, [
    defaultServerService.server.id,
    globalContextService,
    workspace,
    workspaceServer,
  ]);

  const rootState$ = useMemo(
    () =>
      workspace
        ? LiveData.from(
            workspace.engine.doc.docState$(workspace.id).pipe(
              map(state => {
                if (state.ready) return 'ready';
                if (state.persistenceErrorMessage) return 'storage-error';
                if (state.syncRetrying || state.syncErrorMessage)
                  return 'retrying';
                return 'loading';
              })
            ),
            'loading' as const
          )
        : null,
    [workspace]
  );
  const rootState = useLiveData(rootState$);

  const [showSetupModal] = useState(() => !hasSeenMobileSetup());

  if (!workspace) return <AppFallback />;
  if (rootState !== 'ready') {
    return meta.flavour === 'nota-sync' ? (
      <SyncLoading state={rootState ?? 'loading'} />
    ) : (
      <AppFallback />
    );
  }

  return (
    <FrameworkScope scope={workspaceServer?.scope}>
      <FrameworkScope scope={workspace.scope}>
        <AffineErrorBoundary height="100dvh">
          <SWRConfigProvider>
            <WorkspaceDialogs />
            {showSetupModal ? (
              <Suspense fallback={null}>
                <MobileSetupModal />
              </Suspense>
            ) : null}
            {workspace.flavour === 'google-drive' ? (
              <Suspense fallback={null}>
                <GoogleDriveRecoveryNotice />
              </Suspense>
            ) : null}

            {/* ---- some side-effect components ---- */}
            <PeekViewManagerModal />
            <uniReactRoot.Root />
            <WorkspaceSideEffects />
            <Suspense fallback={null}>
              <LocalPersistenceStatus />
            </Suspense>
            {children}
            <UpdateReadiness />
          </SWRConfigProvider>
        </AffineErrorBoundary>
      </FrameworkScope>
    </FrameworkScope>
  );
};

function UpdateReadiness() {
  const updates = useContext(MobileAppContext)?.updates;
  useEffect(() => updates?.workspaceReady(), [updates]);
  return null;
}
