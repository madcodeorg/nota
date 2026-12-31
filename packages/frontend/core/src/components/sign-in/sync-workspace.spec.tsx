/** @vitest-environment happy-dom */

import { Component as DesktopWorkspace } from '@nota/core/desktop/pages/workspace';
import { Component as MobileWorkspace } from '@nota/core/mobile/pages/workspace';
import { DefaultServerService } from '@nota/core/modules/cloud';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { WorkspacesService } from '@nota/core/modules/workspace';
import { NotaSyncWorkspaceFlavourProvider } from '@nota/core/modules/workspace-engine/impls/nota-sync';
import { type FrameworkProvider, FrameworkRoot, LiveData } from '@nota/infra';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { of } from 'rxjs';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@nota/core/desktop/pages/workspace/share/share-page', () => ({
  SharePage: () => <div>Share page</div>,
}));
vi.mock('@nota/core/desktop/pages/workspace/layouts/workspace-layout', () => ({
  WorkspaceLayout: () => <div>Private notes</div>,
}));
vi.mock('@nota/core/desktop/pages/workspace/use-ai-workspace-index', () => ({
  useAIWorkspaceIndex: vi.fn(),
}));
vi.mock('@nota/core/desktop/pages/workspace/all-page/all-page', () => ({}));
vi.mock('@nota/core/desktop/components/app-container', () => ({
  AppContainer: () => <div>Loading</div>,
}));
vi.mock('@nota/core/modules/open-in-app', () => ({
  OpenInAppGuard: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock('@nota/core/mobile/pages/workspace/layout', () => ({
  WorkspaceLayout: () => <div>Private notes</div>,
}));
vi.mock('@nota/core/mobile/pages/workspace/sync-loading', () => ({
  SyncLoading: () => <div>Loading</div>,
}));
vi.mock('@nota/core/mobile/pages/workspace/workbench-root', () => ({
  MobileWorkbenchRoot: () => null,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe.each([
  ['desktop', DesktopWorkspace],
  ['mobile', MobileWorkspace],
] as const)('%s cached workspace route', (_, WorkspaceRoute) => {
  test.each([null, { id: 'B' }])(
    'releases A and leaves the note URL when the active user becomes %j',
    async next => {
      localStorage.setItem('nota-sync-workspaces:v1', '["private"]');
      localStorage.setItem(
        'nota-sync-workspace-metadata:v1',
        JSON.stringify({
          private: { id: 'private', ownerUserId: 'A' },
        })
      );
      const user$ = new LiveData<{ id: string } | null>(null);
      const sync = {
        user$,
        ready: new Promise<void>(() => {}),
        getAccessToken: () => null,
      };
      const dispose = vi.fn();
      const workspace = {
        id: 'private',
        flavour: 'nota-sync',
        // eslint-disable-next-line rxjs/finnish -- Match the document engine API.
        engine: { doc: { docState$: () => of({ ready: true }) } },
      };
      const globalContext = {
        workspaceId: { set: vi.fn() },
        workspaceFlavour: { set: vi.fn() },
      };
      const framework = {
        get(token: unknown) {
          if (token === NotaSyncService) return sync;
          if (token === DefaultServerService)
            return { server: { id: 'default' } };
          if (token === GlobalContextService) return { globalContext };
          if (token === WorkspacesService) return workspaces;
          return {};
        },
      } as FrameworkProvider;
      const provider = new NotaSyncWorkspaceFlavourProvider(framework);
      const workspaces = {
        list: provider,
        open: () => ({ workspace, dispose }),
      };
      try {
        render(
          <FrameworkRoot framework={framework}>
            <MemoryRouter initialEntries={['/workspace/private/note']}>
              <Routes>
                <Route
                  path="/workspace/:workspaceId/:docId"
                  element={<WorkspaceRoute />}
                />
                <Route path="/" element={<div>Workspace index</div>} />
              </Routes>
            </MemoryRouter>
          </FrameworkRoot>
        );
        expect(screen.getByText('Loading')).toBeTruthy();
        act(() => user$.next({ id: 'A' }));
        expect(await screen.findByText('Private notes')).toBeTruthy();
        act(() => user$.next(next));
        expect(screen.queryByText('Private notes')).toBeNull();
        expect(await screen.findByText('Workspace index')).toBeTruthy();
        expect(screen.queryByText('Share page')).toBeNull();
        if (WorkspaceRoute === DesktopWorkspace) {
          expect(dispose).toHaveBeenCalled();
          expect(window.currentWorkspace).toBeUndefined();
          expect(window.exportWorkspaceSnapshot).toBeUndefined();
        }
      } finally {
        provider.dispose();
      }
    }
  );
});
