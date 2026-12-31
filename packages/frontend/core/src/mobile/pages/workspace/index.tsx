import { usePageHelper } from '@nota/core/blocksuite/block-suite-page-list/utils';
import { AffineErrorBoundary } from '@nota/core/components/affine/affine-error-boundary';
import { AffineErrorComponent } from '@nota/core/components/affine/affine-error-boundary/affine-error-fallback';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { useSyncWorkspaceRoute } from '@nota/core/components/sign-in/sync-workspace';
import { useTabletKeyboardShortcuts } from '@nota/core/mobile/hooks/use-tablet-keyboard-shortcuts';
import {
  TabletShellContext,
  useTabletShell,
  useTabletShellState,
} from '@nota/core/mobile/hooks/use-tablet-layout';
import { workbenchRoutes } from '@nota/core/mobile/workbench-router';
import { ServersService } from '@nota/core/modules/cloud';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { TemplateDocService } from '@nota/core/modules/template-doc';
import { WorkbenchService } from '@nota/core/modules/workbench';
import {
  isServerBackedWorkspaceFlavour,
  WorkspaceService,
  WorkspacesService,
} from '@nota/core/modules/workspace';
import {
  FrameworkScope,
  useLiveData,
  useService,
  useServices,
} from '@nota/infra';
import {
  lazy as reactLazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  matchPath,
  Navigate,
  type RouteObject,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import { AppFallback } from '../../components/app-fallback';
import { WorkspaceLayout } from './layout';
import { SyncLoading } from './sync-loading';
import { MobileWorkbenchRoot } from './workbench-root';

const PageNotFound = reactLazy(() =>
  import('@nota/core/desktop/pages/404').then(m => ({
    default: m.PageNotFound,
  }))
);

const SharePage = BUILD_CONFIG.isMobileWeb
  ? reactLazy(() =>
      import('@nota/core/desktop/pages/workspace/share/share-page').then(m => ({
        default: m.SharePage,
      }))
    )
  : () => null;

const TabletSidebar = reactLazy(() =>
  import('@nota/core/mobile/components/tablet-sidebar').then(m => ({
    default: m.TabletSidebar,
  }))
);

// Resolve the route before committing navigation so the first render doesn't
// suspend on a chunk that the router could already have loaded.
const mobileRoutes = workbenchRoutes.map(route => {
  if (!('lazy' in route)) return route;
  const { path, lazy } = route;
  return {
    path,
    lazy: async () => {
      const { Component } = await lazy();
      return {
        element: (
          <AffineErrorBoundary key={path}>
            <Suspense>
              <Component />
            </Suspense>
          </AffineErrorBoundary>
        ),
      };
    },
    errorElement: <AffineErrorComponent />,
  };
});

const TabletKeyboardShortcuts = () => {
  const { toggleSidebar } = useTabletShell();
  const workbench = useService(WorkbenchService).workbench;
  const workspace = useService(WorkspaceService).workspace;
  const workspaceDialogService = useService(WorkspaceDialogService);
  const docsService = useService(DocsService);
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
  }, [
    createPage,
    docsService,
    enablePageTemplate,
    pageTemplateDocId,
    workbench,
  ]);

  const handleOpenSearch = useCallback(() => {
    workbench.open('/search');
  }, [workbench]);

  const handleOpenSettings = useCallback(() => {
    workspaceDialogService.open('setting', { activeTab: 'appearance' });
  }, [workspaceDialogService]);

  useTabletKeyboardShortcuts({
    enabled: true,
    onSearch: handleOpenSearch,
    onNewPage: handleNewPage,
    onToggleSidebar: toggleSidebar,
    onOpenSettings: handleOpenSettings,
  });

  return null;
};

const tabletShellStyle = {
  display: 'flex',
  height: '100dvh',
  width: '100%',
  overflow: 'hidden',
  background: 'var(--affine-background-primary-color)',
} as const;

const tabletContentStyle = {
  flex: 1,
  minWidth: 0,
  height: '100%',
  overflowY: 'auto',
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
} as const;

const ResponsiveWorkspaceShell = ({ routes }: { routes: RouteObject[] }) => {
  const { isTablet } = useTabletShell();

  // Keep the router and active page mounted across rotation and split view.
  return (
    <div
      data-testid={isTablet ? 'tablet-workspace-shell' : undefined}
      style={isTablet ? tabletShellStyle : { display: 'contents' }}
    >
      {isTablet && <TabletKeyboardShortcuts />}
      {isTablet && (
        <Suspense>
          <TabletSidebar />
        </Suspense>
      )}
      <div style={isTablet ? tabletContentStyle : { display: 'contents' }}>
        <MobileWorkbenchRoot routes={routes} />
      </div>
    </div>
  );
};

export const Component = () => {
  const tabletShell = useTabletShellState();
  const { workspacesService, serversService } = useServices({
    WorkspacesService,
    ServersService,
  });

  const params = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // todo(pengx17): dedupe the code with core
  // check if we are in detail doc route, if so, maybe render share page
  const detailDocRoute = useMemo(() => {
    const match = matchPath(
      '/workspace/:workspaceId/:docId',
      location.pathname
    );
    if (
      match &&
      match.params.docId &&
      match.params.workspaceId &&
      // TODO(eyhn): need a better way to check if it's a docId
      workbenchRoutes.find(route =>
        matchPath(route.path, '/' + match.params.docId)
      )?.path === '/:pageId'
    ) {
      return {
        docId: match.params.docId,
        workspaceId: match.params.workspaceId,
      };
    } else {
      return null;
    }
  }, [location.pathname]);

  const [workspaceNotFound, setWorkspaceNotFound] = useState(false);
  const listLoading = useLiveData(workspacesService.list.isRevalidating$);
  const workspaces = useLiveData(workspacesService.list.workspaces$);
  const meta = useMemo(() => {
    return workspaces.find(({ id }) => id === params.workspaceId);
  }, [workspaces, params.workspaceId]);

  // if listLoading is false, we can show 404 page, otherwise we should show loading page.
  useEffect(() => {
    if (listLoading === false && meta === undefined) {
      setWorkspaceNotFound(true);
    }
    if (meta) {
      setWorkspaceNotFound(false);
    }
  }, [listLoading, meta, workspacesService]);

  // if workspace is not found, we should retry
  const retryTimesRef = useRef(3);
  useEffect(() => {
    retryTimesRef.current = 3; // reset retry times
    workspacesService.list.revalidate();
  }, [params.workspaceId, workspacesService.list]);
  useEffect(() => {
    if (listLoading === false && meta === undefined) {
      const timer = setInterval(() => {
        if (retryTimesRef.current > 0) {
          workspacesService.list.revalidate();
          retryTimesRef.current--;
        }
      }, 5000);
      return () => clearInterval(timer);
    }
    return;
  }, [listLoading, meta, workspaceNotFound, workspacesService]);

  // server search params
  const serverParam = searchParams.get('server');
  const serverFromSearchParams = useLiveData(
    useMemo(
      () =>
        serverParam ? serversService.serverByBaseUrl$(serverParam) : undefined,
      [serverParam, serversService]
    )
  );
  // server from workspace
  const workspaceFlavour = meta?.flavour;
  const serverFromWorkspace = useLiveData(
    useMemo(
      () =>
        workspaceFlavour && isServerBackedWorkspaceFlavour(workspaceFlavour)
          ? serversService.server$(workspaceFlavour)
          : undefined,
      [serversService, workspaceFlavour]
    )
  );
  const server = serverFromWorkspace ?? serverFromSearchParams;

  const syncRoute = useSyncWorkspaceRoute(
    params.workspaceId,
    meta,
    listLoading
  );
  if (syncRoute === 'redirect') return <Navigate to="/" replace />;
  if (syncRoute === 'loading') {
    return <SyncLoading key={params.workspaceId} />;
  }
  if (workspaceNotFound && !meta) {
    if (
      BUILD_CONFIG.isMobileWeb /* only browser has share page */ &&
      detailDocRoute
    ) {
      return (
        <FrameworkScope scope={server?.scope}>
          <Suspense>
            <SharePage
              docId={detailDocRoute.docId}
              workspaceId={detailDocRoute.workspaceId}
            />
          </Suspense>
        </FrameworkScope>
      );
    }
    return (
      <Suspense>
        <PageNotFound noPermission />
      </Suspense>
    );
  }
  if (!meta) {
    return <AppFallback />;
  }
  return (
    <TabletShellContext.Provider value={tabletShell}>
      <WorkspaceLayout key={meta.id} meta={meta}>
        <ResponsiveWorkspaceShell routes={mobileRoutes} />
      </WorkspaceLayout>
    </TabletShellContext.Provider>
  );
};
