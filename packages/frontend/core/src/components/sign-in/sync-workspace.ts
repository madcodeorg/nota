import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { FirstWorkspaceExistsError } from '@nota/core/modules/nota-sync/services/nota-sync';
import type {
  Workspace,
  WorkspaceMetadata,
} from '@nota/core/modules/workspace';
import type { WorkspaceTransformService } from '@nota/core/modules/workspace/services/transform';
import {
  getDefaultNotaSyncBlobMode,
  getNotaSyncWorkspaceAccess,
  isNotaSyncWorkspacePaused,
  registerNotaSyncWorkspaces,
} from '@nota/core/modules/workspace-engine/impls/nota-sync';
import { useLiveData, useService } from '@nota/infra';

// Cached Sync URLs can outlive a session. Never send them to the public share
// route, including while the saved account or a newly registered list loads.
export function useSyncWorkspaceRoute(
  id: string | undefined,
  meta: WorkspaceMetadata | undefined,
  listLoading: boolean
) {
  const user = useLiveData(useService(NotaSyncService).user$);
  if (!id || (meta && meta.flavour !== 'nota-sync')) return;
  const access = getNotaSyncWorkspaceAccess(id, user?.id);
  if (!access && !meta) return;
  if (access === 'owned') return meta ? undefined : 'loading';
  return !user && listLoading ? 'loading' : 'redirect';
}

export async function syncWorkspaceAfterSignIn(
  sync: NotaSyncService,
  workspace: Workspace | undefined,
  transform: WorkspaceTransformService,
  isCurrent: () => boolean
): Promise<WorkspaceMetadata | undefined> {
  const userId = sync.user$.value?.id;
  if (!userId || !isCurrent()) return;

  if (!sync.remoteWorkspaces$.value.length) {
    if (workspace?.flavour !== 'local') return;
    if (getDefaultNotaSyncBlobMode() === 'google-drive') {
      throw new Error(
        'Confirm your Google Drive attachment account in Backup & Sync to start syncing.'
      );
    }
    try {
      return await transform.transformLocalToCloud(
        workspace,
        null,
        'nota-sync',
        { firstForAccount: userId }
      );
    } catch (error) {
      // Another device won first creation. The service refreshed the list.
      if (!(error instanceof FirstWorkspaceExistsError)) throw error;
      if (!isCurrent()) return;
      if (!sync.remoteWorkspaces$.value.length) throw error;
    }
  }

  const target = existingSyncWorkspace(sync, workspace);
  if (!target && workspace?.flavour === 'local') {
    throw new Error(
      'Your synced notes are unavailable. Check for a paused workspace or try again.'
    );
  }
  return target;
}

export function existingSyncWorkspace(
  sync: NotaSyncService,
  workspace?: Workspace
): WorkspaceMetadata | undefined {
  const userId = sync.user$.value?.id;
  if (!userId || sync.status$.value !== 'unlocked') return;
  const visible = registerNotaSyncWorkspaces(
    userId,
    sync.remoteWorkspaces$.value
  );
  if (
    workspace?.flavour === 'nota-sync' &&
    visible.some(ws => ws.id === workspace.id)
  )
    return;
  const last = localStorage.getItem('last_workspace_id');
  const eligible = visible.filter(
    ws => !isNotaSyncWorkspacePaused(ws.id) && sync.getWorkspaceKey(ws.id)
  );
  const target = eligible.find(ws => ws.id === last) ?? eligible[0];
  if (target) return { id: target.id, flavour: 'nota-sync' };
  return undefined;
}
