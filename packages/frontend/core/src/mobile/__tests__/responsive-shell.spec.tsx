/**
 * @vitest-environment happy-dom
 */
/* eslint-disable rxjs/finnish */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const workbenchOpen = vi.fn();
  const workbenchOpenDoc = vi.fn();
  const dialogOpen = vi.fn();
  const globalDialogOpen = vi.fn();
  const jumpToPage = vi.fn();
  const createPage = vi.fn(() => ({ id: 'doc-new-1' }));
  const googleConnect = vi.fn().mockResolvedValue(undefined);
  const workspaces = [
    { id: 'local-ws-1', flavour: 'local' },
    { id: 'drive-ws-1', flavour: 'google-drive' },
  ];
  const cacheSet = vi.fn();

  const tokens = {
    DocsServiceToken: Symbol('DocsService'),
    JournalServiceToken: Symbol('JournalService'),
    GlobalCacheServiceToken: Symbol('GlobalCacheService'),
    GlobalContextServiceToken: Symbol('GlobalContextService'),
    GlobalDialogServiceToken: Symbol('GlobalDialogService'),
    GoogleAuthServiceToken: Symbol('GoogleAuthService'),
    ServersServiceToken: Symbol('ServersService'),
    TemplateDocServiceToken: Symbol('TemplateDocService'),
    VirtualKeyboardServiceToken: Symbol('VirtualKeyboardService'),
    WorkbenchServiceToken: Symbol('WorkbenchService'),
    WorkspaceDialogServiceToken: Symbol('WorkspaceDialogService'),
    WorkspaceServiceToken: Symbol('WorkspaceService'),
    WorkspacesServiceToken: Symbol('WorkspacesService'),
  };

  return {
    cacheSet,
    createPage,
    dialogOpen,
    globalDialogOpen,
    googleConnect,
    googleStatus: 'connected' as 'connected' | 'disconnected' | 'error',
    googleUser: {
      email: 'tablet@example.com',
      name: 'Tablet User',
      sub: 'sub-1',
    },
    jumpToPage,
    pausedIds: new Set<string>(),
    pathname: '/home',
    servers: [] as Array<{ id: string; baseUrl: string; scope: unknown }>,
    tokens,
    workbenchOpen,
    workbenchOpenDoc,
    workspaces,
    workspacesService: {
      list: {
        isRevalidating$: false,
        workspaces$: workspaces,
        revalidate: vi.fn(),
      },
    },
  };
});

vi.mock('@nota/component', () => ({
  Divider: () => <hr />,
  IconButton: ({
    icon,
    onClick,
    'aria-label': ariaLabel,
    'data-testid': testId,
  }: {
    icon?: ReactNode;
    onClick?: () => void;
    'aria-label'?: string;
    'data-testid'?: string;
  }) => (
    <button
      type="button"
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={onClick}
    >
      {icon}
    </button>
  ),
  Menu: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  MenuItem: ({
    children,
    onClick,
  }: {
    children?: ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  SafeArea: ({
    children,
    id,
    className,
    style,
  }: {
    children?: ReactNode;
    id?: string;
    className?: string;
    style?: Record<string, string>;
  }) => (
    <div id={id} className={className} style={style}>
      {children}
    </div>
  ),
}));

vi.mock('@nota/infra', () => ({
  LiveData: { from: (value: unknown) => value },
  FrameworkScope: ({ children }: { children?: ReactNode }) => children,
  useLiveData: (value: unknown) => value,
  useServices: () => ({
    workspacesService: mocks.workspacesService,
    serversService: {},
  }),
  useService: (token: unknown) => {
    switch (token) {
      case mocks.tokens.WorkbenchServiceToken:
        return {
          workbench: {
            location$: { pathname: mocks.pathname },
            open: mocks.workbenchOpen,
            openDoc: mocks.workbenchOpenDoc,
          },
        };
      case mocks.tokens.WorkspaceDialogServiceToken:
        return { open: mocks.dialogOpen };
      case mocks.tokens.GlobalDialogServiceToken:
        return { open: mocks.globalDialogOpen };
      case mocks.tokens.WorkspaceServiceToken:
        return {
          workspace: {
            id: 'local-ws-1',
            docCollection: {},
          },
        };
      case mocks.tokens.WorkspacesServiceToken:
        return mocks.workspacesService;
      case mocks.tokens.DocsServiceToken:
        return { duplicateFromTemplate: vi.fn() };
      case mocks.tokens.JournalServiceToken:
        return { journalDate$: () => null };
      case mocks.tokens.TemplateDocServiceToken:
        return {
          setting: {
            enablePageTemplate$: false,
            pageTemplateDocId$: null,
          },
        };
      case mocks.tokens.VirtualKeyboardServiceToken:
        return { visible$: false };
      case mocks.tokens.GlobalCacheServiceToken:
        return { globalCache: { set: mocks.cacheSet, watch: () => 'home' } };
      default:
        return {};
    }
  },
  useServiceOptional: (token: unknown) => {
    switch (token) {
      case mocks.tokens.WorkspaceServiceToken:
        return { workspace: { id: 'local-ws-1' } };
      case mocks.tokens.ServersServiceToken:
        return { servers$: mocks.servers };
      case mocks.tokens.GoogleAuthServiceToken:
        return {
          connect: mocks.googleConnect,
          session: {
            status$: mocks.googleStatus,
            userInfo$: mocks.googleUser,
          },
        };
      default:
        return null;
    }
  },
}));

vi.mock('@nota/core/modules/workbench', () => ({
  WorkbenchService: mocks.tokens.WorkbenchServiceToken,
  WorkbenchLink: ({
    children,
    to,
    replaceHistory: _replaceHistory,
    ...props
  }: ComponentProps<'a'> & {
    to: string;
    replaceHistory?: boolean;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@nota/core/modules/dialogs', () => ({
  GlobalDialogService: mocks.tokens.GlobalDialogServiceToken,
  WorkspaceDialogService: mocks.tokens.WorkspaceDialogServiceToken,
}));

vi.mock('@nota/core/modules/workspace', () => ({
  isServerBackedWorkspaceFlavour: () => false,
  WorkspaceService: mocks.tokens.WorkspaceServiceToken,
  WorkspacesService: mocks.tokens.WorkspacesServiceToken,
}));

vi.mock('@nota/core/modules/cloud', () => ({
  AuthService: Symbol('AuthService'),
  ServersService: mocks.tokens.ServersServiceToken,
}));

vi.mock('@nota/core/modules/google-auth', () => ({
  GoogleAuthService: mocks.tokens.GoogleAuthServiceToken,
}));

vi.mock('@nota/core/modules/doc', () => ({
  DocsService: mocks.tokens.DocsServiceToken,
}));

vi.mock('@nota/core/modules/template-doc', () => ({
  TemplateDocService: mocks.tokens.TemplateDocServiceToken,
}));

vi.mock('@nota/core/modules/storage', () => ({
  GlobalCacheService: mocks.tokens.GlobalCacheServiceToken,
}));

vi.mock('@nota/core/modules/global-context', () => ({
  GlobalContextService: mocks.tokens.GlobalContextServiceToken,
}));

vi.mock('@nota/core/modules/workspace-engine/impls/google-drive', () => ({
  isGoogleDriveWorkspaceSyncPaused: (id: string) => mocks.pausedIds.has(id),
}));

vi.mock('@nota/core/blocksuite/block-suite-page-list/utils', () => ({
  usePageHelper: () => ({ createPage: mocks.createPage }),
}));

vi.mock('@nota/core/components/hooks/nota-async-hooks', () => ({
  useAsyncCallback: (fn: (...args: unknown[]) => unknown) => fn,
}));

vi.mock('@nota/core/components/hooks/use-navigate-helper', () => ({
  useNavigateHelper: () => ({
    jumpToPage: mocks.jumpToPage,
    jumpToSignIn: vi.fn(),
    openPage: vi.fn(),
  }),
}));

vi.mock('@nota/core/components/hooks/use-workspace-info', () => ({
  useWorkspaceInfo: (ws: { id: string; flavour: string }) => ({
    isOwner: true,
    name:
      ws.flavour === 'google-drive'
        ? 'Drive Workspace'
        : ws.flavour === 'nota-sync'
          ? 'Synced Notes'
          : 'Local Notes',
  }),
}));

vi.mock('@nota/core/components/workspace-avatar', () => ({
  WorkspaceAvatar: ({ name }: { name?: string }) => (
    <span data-testid="workspace-avatar">{name}</span>
  ),
}));

vi.mock('@nota/i18n', () => ({
  useI18n: () => new Proxy({}, { get: (_t, key) => () => String(key) }),
}));

vi.mock('@nota/track', () => ({
  default: {
    $: { navigationPanel: { $: { createDoc: vi.fn() } } },
  },
}));

vi.mock('../modules/virtual-keyboard/services/virtual-keyboard', () => ({
  VirtualKeyboardService: mocks.tokens.VirtualKeyboardServiceToken,
}));

vi.mock('../components/navigation', () => ({
  NavigationPanelCollections: () => <div data-testid="nav-collections" />,
  NavigationPanelFavorites: () => <div data-testid="nav-favorites" />,
  NavigationPanelOrganize: () => <div data-testid="nav-organize" />,
  NavigationPanelTags: () => <div data-testid="nav-tags" />,
}));

vi.mock('../views/home-hub', () => ({
  HomeHub: () => <div data-testid="sidebar-workspace-hub" />,
}));

vi.mock('../components/workspace-selector', () => ({
  WorkspaceSelector: () => <div data-testid="workspace-selector-stub" />,
}));

vi.mock('@nota/core/modules/journal', () => ({
  JournalService: mocks.tokens.JournalServiceToken,
}));

vi.mock('@nota/core/modules/feature-flag', () => ({
  FeatureFlagService: Symbol('FeatureFlagService'),
}));

vi.mock('@nota/core/modules/doc-display-meta', () => ({
  DocDisplayMetaService: Symbol('DocDisplayMetaService'),
}));

vi.mock('@nota/core/components/sign-in/sync-workspace', () => ({
  useSyncWorkspaceRoute: () => undefined,
}));
vi.mock('../workbench-router', () => ({ workbenchRoutes: [] }));
vi.mock('../pages/workspace/layout', () => ({
  WorkspaceLayout: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../pages/workspace/sync-loading', () => ({ SyncLoading: () => null }));
vi.mock('../pages/workspace/workbench-root', () => ({
  MobileWorkbenchRoot: () => <textarea aria-label="Draft" />,
}));

import { AppTabs } from '../components/app-tabs';
import { TabletSidebar } from '../components/tablet-sidebar';
import { SelectorMenu } from '../components/workspace-selector/menu';
import {
  resolveTabletShortcutAction,
  useTabletKeyboardShortcuts,
} from '../hooks/use-tablet-keyboard-shortcuts';
import {
  TABLET_BREAKPOINT_PX,
  TabletShellContext,
} from '../hooks/use-tablet-layout';
import { Component as MobileWorkspace } from '../pages/workspace';

describe('responsive tablet/phone mobile shell', () => {
  beforeEach(() => {
    mocks.workbenchOpen.mockReset();
    mocks.dialogOpen.mockReset();
    mocks.globalDialogOpen.mockReset();
    mocks.jumpToPage.mockReset();
    mocks.pausedIds.clear();
    mocks.googleStatus = 'connected';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  test('preserves a workbench draft when switching to tablet and back', async () => {
    let matches = false;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();

    vi.stubGlobal('matchMedia', (query: string) => ({
      addEventListener: (
        _type: string,
        cb: (e: MediaQueryListEvent) => void
      ) => {
        listeners.add(cb);
      },
      addListener: vi.fn(),
      matches: query.includes(`${TABLET_BREAKPOINT_PX}px`) ? matches : false,
      media: query,
      removeEventListener: (
        _type: string,
        cb: (e: MediaQueryListEvent) => void
      ) => {
        listeners.delete(cb);
      },
      removeListener: vi.fn(),
    }));

    const resize = (tablet: boolean) => {
      matches = tablet;
      act(() => {
        for (const cb of listeners) cb({ matches } as MediaQueryListEvent);
      });
    };
    window.localStorage.setItem('nota-tablet-sidebar-open', 'true');
    render(
      <MemoryRouter initialEntries={['/workspace/local-ws-1/ai']}>
        <Routes>
          <Route
            path="/workspace/:workspaceId/*"
            element={<MobileWorkspace />}
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('tablet-sidebar')).toBeNull();
    const draft = screen.getByRole('textbox');
    fireEvent.change(draft, { target: { value: 'Phone draft' } });

    resize(true);
    expect(await screen.findByTestId('tablet-sidebar')).toBeTruthy();
    expect(screen.getByDisplayValue('Phone draft')).toBe(draft);
    fireEvent.change(draft, { target: { value: 'Tablet draft' } });

    resize(false);
    expect(screen.queryByTestId('tablet-sidebar')).toBeNull();
    expect(screen.getByDisplayValue('Tablet draft')).toBe(draft);
  });

  test('shows TabletSidebar and hides AppTabs on iPad/tablet, reversed on phone', () => {
    const SidebarHost = () => {
      const [sidebarOpen, setSidebarOpen] = useState(true);
      return (
        <TabletShellContext.Provider
          value={{
            isTablet: true,
            sidebarOpen,
            setSidebarOpen,
            toggleSidebar: () => setSidebarOpen(prev => !prev),
          }}
        >
          <TabletSidebar />
          <AppTabs fixed={false} />
        </TabletShellContext.Provider>
      );
    };

    const { rerender } = render(<SidebarHost />);
    expect(screen.getByTestId('tablet-sidebar')).toBeTruthy();
    expect(screen.queryByTestId('tablet-nav-meetings')).toBeNull();
    expect(screen.getByTestId('tablet-nav-ai')).toBeTruthy();
    expect(screen.getByTestId('tablet-nav-trash')).toBeTruthy();
    expect(document.getElementById('app-tabs')).toBeNull();

    fireEvent.click(screen.getByTestId('tablet-nav-ai'));
    expect(mocks.workbenchOpen).toHaveBeenCalledWith('/ai');

    fireEvent.click(screen.getByTestId('tablet-sidebar-collapse'));
    expect(screen.queryByTestId('tablet-sidebar')).toBeNull();

    rerender(
      <TabletShellContext.Provider
        value={{
          isTablet: false,
          sidebarOpen: true,
          setSidebarOpen: vi.fn(),
          toggleSidebar: vi.fn(),
        }}
      >
        <TabletSidebar />
        <AppTabs fixed={false} />
      </TabletShellContext.Provider>
    );

    expect(screen.queryByTestId('tablet-sidebar')).toBeNull();
    expect(document.getElementById('app-tabs')).toBeTruthy();
    const dock = screen.getAllByRole('tab');
    expect(dock.map(item => item.getAttribute('aria-label'))).toEqual([
      'Home',
      'Library',
      'New note',
      'Journal',
      'Nota AI',
    ]);
    expect(
      screen.getByRole('tab', { name: 'Library' }).getAttribute('href')
    ).toBe('/all');
    expect(
      screen.getByRole('tab', { name: 'Nota AI' }).getAttribute('href')
    ).toBe('/ai');
    fireEvent.click(screen.getByRole('tab', { name: 'New note' }));
    expect(mocks.workbenchOpenDoc).toHaveBeenCalledWith({
      docId: 'doc-new-1',
      fromTab: 'true',
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Journal' }));
    expect(mocks.workbenchOpen).toHaveBeenCalledWith('/journals', {
      at: 'active',
    });

    mocks.cacheSet.mockClear();
    mocks.pathname = '/ai';
    rerender(
      <TabletShellContext.Provider
        value={{
          isTablet: false,
          sidebarOpen: true,
          setSidebarOpen: vi.fn(),
          toggleSidebar: vi.fn(),
        }}
      >
        <AppTabs fixed={false} />
      </TabletShellContext.Provider>
    );
    expect(mocks.cacheSet).toHaveBeenCalledWith(expect.any(String), 'ai');
    mocks.pathname = '/home';
  });

  test('SelectorMenu shows Local and Google Drive workspaces without Nota Cloud and opens create-workspace', () => {
    mocks.pausedIds.add('drive-ws-1');
    const onClose = vi.fn();

    render(<SelectorMenu onClose={onClose} />);

    const menu = screen.getByTestId('mobile-workspace-selector-menu');
    expect(menu.textContent).toContain('Local');
    expect(menu.textContent).toContain('Google Drive');
    expect(menu.textContent).toContain('tablet@example.com (paused)');
    expect(menu.textContent).not.toContain('Nota Cloud');

    fireEvent.click(screen.getByTestId('mobile-create-workspace-button'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocks.globalDialogOpen).toHaveBeenCalledWith('create-workspace', {
      serverId: undefined,
    });
  });

  test('opens a discovered Nota Cloud workspace alongside local and Drive notes', () => {
    const onClose = vi.fn();
    mocks.workspaces.push({ id: 'nota-ws-1', flavour: 'nota-sync' });
    try {
      render(<SelectorMenu onClose={onClose} />);
      expect(screen.getByText('Nota Cloud')).toBeTruthy();
      expect(screen.getByText('Google Drive')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Synced Notes/ }));
      expect(mocks.jumpToPage).toHaveBeenCalledWith('nota-ws-1', 'home');
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      mocks.workspaces.pop();
    }
  });

  test('resolves and dispatches iPad hardware keyboard shortcuts only when enabled', () => {
    expect(
      resolveTabletShortcutAction({
        altKey: false,
        ctrlKey: false,
        defaultPrevented: false,
        isComposing: false,
        key: 'k',
        metaKey: true,
        shiftKey: false,
      })
    ).toBe('search');
    expect(
      resolveTabletShortcutAction({
        altKey: false,
        ctrlKey: true,
        defaultPrevented: false,
        isComposing: false,
        key: '\\',
        metaKey: false,
        shiftKey: false,
      })
    ).toBe('toggle-sidebar');
    expect(
      resolveTabletShortcutAction({
        altKey: false,
        ctrlKey: false,
        defaultPrevented: false,
        isComposing: false,
        key: 'k',
        metaKey: false,
        shiftKey: false,
      })
    ).toBeNull();

    const onSearch = vi.fn();
    const onNewPage = vi.fn();
    const onToggleSidebar = vi.fn();
    const onOpenSettings = vi.fn();

    const ShortcutHost = ({ enabled }: { enabled: boolean }) => {
      useTabletKeyboardShortcuts({
        enabled,
        onNewPage,
        onOpenSettings,
        onSearch,
        onToggleSidebar,
      });
      return <div />;
    };

    const { rerender } = render(<ShortcutHost enabled />);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    fireEvent.keyDown(window, { key: 'n', metaKey: true });
    fireEvent.keyDown(window, { key: '\\', metaKey: true });
    fireEvent.keyDown(window, { key: ',', metaKey: true });

    expect(onSearch).toHaveBeenCalledOnce();
    expect(onNewPage).toHaveBeenCalledOnce();
    expect(onToggleSidebar).toHaveBeenCalledOnce();
    expect(onOpenSettings).toHaveBeenCalledOnce();

    rerender(<ShortcutHost enabled={false} />);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(onSearch).toHaveBeenCalledOnce();
  });
});
