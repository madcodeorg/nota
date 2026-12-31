import {
  RouteLogic,
  useNavigateHelper,
} from '@nota/core/components/hooks/use-navigate-helper';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import type { Workspace } from '@nota/core/modules/workspace';
import { useLiveData, useService } from '@nota/infra';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { existingSyncWorkspace } from './sync-workspace';

export function useRestoredSync(workspace: Workspace) {
  const sync = useService(NotaSyncService);
  const pending = useLiveData(sync.pendingWorkspaceOpen$);
  const status = useLiveData(sync.status$);
  const remote = useLiveData(sync.remoteWorkspaces$);
  const { pathname, search, hash } = useLocation();
  const { jumpToPage } = useNavigateHelper();

  useEffect(() => {
    const userId = sync.user$.value?.id;
    if (!userId || status !== 'unlocked' || !remote.length) return;
    const openedKey = 'nota-sync-opened:v1:' + userId;
    if (
      workspace.flavour === 'nota-sync' &&
      remote.some(ws => ws.id === workspace.id)
    ) {
      localStorage.setItem(openedKey, 'true');
      sync.pendingWorkspaceOpen$.next(false);
      return;
    }
    if (!pending || !sync.pendingWorkspaceOpen$.value) return;
    // Only take over a first visit to local Home. Preserve document links and
    // a deliberate return to local notes after using this account here.
    const root = '/workspace/' + workspace.id + '/';
    const isLegacyHome =
      !BUILD_CONFIG.isMobileEdition && pathname === root + 'all';
    if (
      workspace.flavour !== 'local' ||
      search ||
      hash ||
      (pathname !== root + 'home' && !isLegacyHome) ||
      localStorage.getItem(openedKey)
    ) {
      sync.pendingWorkspaceOpen$.next(false);
      return;
    }
    const target = existingSyncWorkspace(sync, workspace);
    if (!target) return;
    sync.pendingWorkspaceOpen$.next(false);
    jumpToPage(target.id, 'home', RouteLogic.REPLACE);
  }, [
    sync,
    pending,
    status,
    remote,
    workspace,
    pathname,
    search,
    hash,
    jumpToPage,
  ]);
}
