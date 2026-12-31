import {
  CloseIcon,
  CollaborationIcon,
  DeleteIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SignOutIcon,
} from '@blocksuite/icons/rc';
import { Divider, IconButton, Menu, MenuItem } from '@nota/component';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { useAttachmentSyncStatus } from '@nota/core/components/hooks/use-attachment-sync-status';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import { useWorkspaceInfo } from '@nota/core/components/hooks/use-workspace-info';
import { WorkspaceAvatar } from '@nota/core/components/workspace-avatar';
import {
  type AuthAccountInfo,
  AuthService,
  type Server,
  ServersService,
} from '@nota/core/modules/cloud';
import { GlobalDialogService } from '@nota/core/modules/dialogs';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import {
  type WorkspaceMetadata,
  WorkspaceService,
  WorkspacesService,
} from '@nota/core/modules/workspace';
import { isServerBackedWorkspaceFlavour } from '@nota/core/modules/workspace/metadata';
import { isGoogleDriveWorkspaceSyncPaused } from '@nota/core/modules/workspace-engine/impls/google-drive';
import { useI18n } from '@nota/i18n';
import {
  FrameworkScope,
  useLiveData,
  useService,
  useServiceOptional,
} from '@nota/infra';
import clsx from 'clsx';
import { type HTMLAttributes, useCallback, useMemo } from 'react';

import * as styles from './menu.css';

const WorkspaceItem = ({
  workspace,
  className,
  ...attrs
}: { workspace: WorkspaceMetadata } & HTMLAttributes<HTMLButtonElement>) => {
  const info = useWorkspaceInfo(workspace);
  const name = info?.name;
  const isOwner = info?.isOwner;
  const current = useServiceOptional(WorkspaceService)?.workspace;
  const files = useAttachmentSyncStatus(
    current?.id === workspace.id ? current : null
  );

  return (
    <li className={styles.wsItem}>
      <button className={clsx(styles.wsCard, className)} {...attrs}>
        <WorkspaceAvatar
          key={workspace.id}
          meta={workspace}
          rounded={6}
          data-testid="workspace-avatar"
          size={32}
          name={name}
          colorfulFallback
        />
        <div className={styles.wsName}>
          {name}
          {files?.warning ? (
            <div className={styles.fileStatus}>{files.label}</div>
          ) : null}
        </div>
        {!isOwner ? <CollaborationIcon fontSize={24} /> : null}
      </button>
    </li>
  );
};

interface WorkspaceListProps {
  items: WorkspaceMetadata[];
  onClick: (workspace: WorkspaceMetadata) => void;
}
export const WorkspaceList = (props: WorkspaceListProps) => {
  const workspaceList = props.items;

  return workspaceList.map(item => (
    <WorkspaceItem
      key={item.id}
      workspace={item}
      onClick={() => props.onClick(item)}
    />
  ));
};

const WorkspaceServerInfo = ({
  server,
  name,
  account,
  accountStatus,
  statusLabel,
  onDeleteServer,
  onSignOut,
}: {
  server: string;
  name: string;
  account?: AuthAccountInfo | null;
  accountStatus?: 'authenticated' | 'unauthenticated';
  statusLabel?: string | null;
  onDeleteServer?: () => void;
  onSignOut?: () => void;
}) => {
  const t = useI18n();
  const isCloud = server !== 'local' && server !== 'google-drive';
  const accountEmail = account?.email ?? null;

  const menuItems = useMemo(
    () =>
      [
        onDeleteServer &&
          server !== 'nota-cloud' &&
          server !== 'local' &&
          server !== 'google-drive' && (
            <MenuItem
              prefixIcon={<DeleteIcon />}
              type="danger"
              key="delete-server"
              onClick={onDeleteServer}
            >
              {t['com.affine.server.delete']()}
            </MenuItem>
          ),
        accountStatus === 'authenticated' && (
          <MenuItem
            prefixIcon={<SignOutIcon />}
            key="sign-out"
            onClick={onSignOut}
            type="danger"
          >
            {t['Sign out']()}
          </MenuItem>
        ),
      ].filter(Boolean),
    [accountStatus, onDeleteServer, onSignOut, server, t]
  );

  return (
    <div className={styles.serverInfo}>
      <div className={styles.serverName}>{name}</div>
      {statusLabel ? (
        <div className={styles.serverAccount}>&nbsp;- {statusLabel}</div>
      ) : isCloud && accountEmail ? (
        <div className={styles.serverAccount}>&nbsp;- {accountEmail}</div>
      ) : null}
      <div className={styles.spaceX} />
      {menuItems.length ? (
        <Menu items={menuItems}>
          <IconButton icon={<MoreHorizontalIcon />} />
        </Menu>
      ) : null}
    </div>
  );
};

const LocalWorkspaces = ({
  workspaces,
  onClickWorkspace,
}: {
  workspaces: WorkspaceMetadata[];
  onClickWorkspace: (workspaceMetadata: WorkspaceMetadata) => void;
}) => {
  const t = useI18n();
  if (workspaces.length === 0) {
    return null;
  }
  return (
    <>
      <WorkspaceServerInfo
        server="local"
        name={t['com.affine.workspaceList.workspaceListType.local']()}
      />
      <WorkspaceList items={workspaces} onClick={onClickWorkspace} />
    </>
  );
};

const GoogleDriveWorkspaces = ({
  workspaces,
  userEmail,
  connected,
  onClickWorkspace,
  onCreateSynced,
  onConnectDrive,
}: {
  workspaces: WorkspaceMetadata[];
  userEmail?: string | null;
  connected: boolean;
  onClickWorkspace: (workspaceMetadata: WorkspaceMetadata) => void;
  onCreateSynced: () => void;
  onConnectDrive: () => void;
}) => {
  if (!connected && workspaces.length === 0) {
    return null;
  }

  const allPaused =
    workspaces.length > 0 &&
    workspaces.every(ws => isGoogleDriveWorkspaceSyncPaused(ws.id));
  const statusLabel = connected
    ? allPaused
      ? `${userEmail ?? 'Connected'} (paused)`
      : (userEmail ?? 'Connected')
    : 'Offline cache';

  return (
    <>
      <WorkspaceServerInfo
        server="google-drive"
        name="Google Drive"
        statusLabel={statusLabel}
      />
      {workspaces.length > 0 ? (
        <WorkspaceList items={workspaces} onClick={onClickWorkspace} />
      ) : (
        <button
          type="button"
          className={styles.driveActionButton}
          onClick={onCreateSynced}
        >
          Create synced workspace
        </button>
      )}
      {!connected && workspaces.length > 0 ? (
        <button
          type="button"
          className={styles.driveActionButton}
          onClick={onConnectDrive}
        >
          Reconnect Google Drive
        </button>
      ) : null}
    </>
  );
};

const CloudWorkSpaceList = ({
  server,
  workspaces,
  onClickWorkspace,
}: {
  server: Server;
  workspaces: WorkspaceMetadata[];
  onClickWorkspace: (workspaceMetadata: WorkspaceMetadata) => void;
}) => {
  const globalContextService = useService(GlobalContextService);
  const globalDialogService = useService(GlobalDialogService);
  const serverName = useLiveData(
    useMemo(() => server.config$.selector(c => c.serverName), [server.config$])
  );
  const authService = useService(AuthService);
  const serversService = useService(ServersService);
  const account = useLiveData(authService.session.account$);
  const accountStatus = useLiveData(authService.session.status$);
  const navigateHelper = useNavigateHelper();

  const currentWorkspaceFlavour = useLiveData(
    globalContextService.globalContext.workspaceFlavour.$
  );

  const handleDeleteServer = useCallback(() => {
    serversService.removeServer(server.id);

    if (currentWorkspaceFlavour === server.id) {
      const otherWorkspace = workspaces.find(w => w.flavour !== server.id);
      if (otherWorkspace) {
        navigateHelper.openPage(otherWorkspace.id, 'all');
      }
    }
  }, [
    currentWorkspaceFlavour,
    navigateHelper,
    server.id,
    serversService,
    workspaces,
  ]);

  const handleSignOut = useAsyncCallback(async () => {
    await authService.signOut();
    navigateHelper.jumpToSignIn();
  }, [authService, navigateHelper]);

  const handleSignIn = useAsyncCallback(async () => {
    globalDialogService.open('sign-in', {
      server: server.baseUrl,
    });
  }, [globalDialogService, server.baseUrl]);

  return (
    <>
      <WorkspaceServerInfo
        server={server.id}
        name={serverName}
        account={account}
        accountStatus={accountStatus}
        onDeleteServer={handleDeleteServer}
        onSignOut={handleSignOut}
      />
      {accountStatus === 'unauthenticated' ? (
        <button
          type="button"
          className={styles.driveActionButton}
          onClick={handleSignIn}
        >
          {tSignInLabel()}
        </button>
      ) : (
        <WorkspaceList items={workspaces} onClick={onClickWorkspace} />
      )}
    </>
  );
};

function tSignInLabel() {
  return 'Sign in';
}

export const SelectorMenu = ({ onClose }: { onClose?: () => void }) => {
  const workspacesService = useService(WorkspacesService);
  const workspaces = useLiveData(workspacesService.list.workspaces$);
  const currentWorkspace = useServiceOptional(WorkspaceService)?.workspace;
  const serversService = useServiceOptional(ServersService);
  const globalDialogService = useService(GlobalDialogService);
  const googleAuthService = useServiceOptional(GoogleAuthService);
  const googleUser = useLiveData(googleAuthService?.session.userInfo$);
  const googleStatus = useLiveData(googleAuthService?.session.status$);
  const { jumpToPage } = useNavigateHelper();

  const servers = useLiveData(serversService?.servers$);
  const selfhostServers = useMemo(
    () => (servers ?? []).filter(s => s.id !== 'nota-cloud'),
    [servers]
  );

  const localWorkspaces = useMemo(
    () =>
      workspaces.filter(
        ({ flavour }) => flavour === 'local'
      ) as WorkspaceMetadata[],
    [workspaces]
  );

  const googleDriveWorkspaces = useMemo(
    () =>
      workspaces.filter(
        ({ flavour }) => flavour === 'google-drive'
      ) as WorkspaceMetadata[],
    [workspaces]
  );

  const notaWorkspaces = useMemo(
    () => workspaces.filter(ws => ws.flavour === 'nota-sync'),
    [workspaces]
  );

  const cloudWorkspaces = useMemo(
    () => workspaces.filter(ws => isServerBackedWorkspaceFlavour(ws.flavour)),
    [workspaces]
  );

  const handleClickWorkspace = useCallback(
    (workspaceMetadata: WorkspaceMetadata) => {
      const id = workspaceMetadata.id;
      if (id !== currentWorkspace?.id) {
        jumpToPage(id, 'home');
      }
      onClose?.();
    },
    [currentWorkspace?.id, jumpToPage, onClose]
  );

  const handleCreateWorkspace = useCallback(
    (serverId?: string) => {
      onClose?.();
      globalDialogService.open('create-workspace', { serverId });
    },
    [globalDialogService, onClose]
  );

  const handleConnectDrive = useAsyncCallback(async () => {
    if (!googleAuthService) return;
    await googleAuthService.connect();
    workspacesService.list.revalidate();
  }, [googleAuthService, workspacesService.list]);

  return (
    <div className={styles.root} data-testid="mobile-workspace-selector-menu">
      <header className={styles.head}>
        Workspace
        <div className={styles.headActions}>
          <IconButton onClick={onClose} size="24" icon={<CloseIcon />} />
        </div>
      </header>
      <div className={styles.divider} />
      <main className={styles.body}>
        <LocalWorkspaces
          workspaces={localWorkspaces}
          onClickWorkspace={handleClickWorkspace}
        />

        {notaWorkspaces.length > 0 ? (
          <>
            {localWorkspaces.length > 0 && <Divider size="thinner" />}
            <WorkspaceServerInfo server="nota-sync" name="Nota Cloud" />
            <WorkspaceList
              items={notaWorkspaces}
              onClick={handleClickWorkspace}
            />
          </>
        ) : null}

        {(googleStatus === 'connected' || googleDriveWorkspaces.length > 0) &&
        (localWorkspaces.length > 0 || notaWorkspaces.length > 0) ? (
          <Divider size="thinner" />
        ) : null}

        <GoogleDriveWorkspaces
          workspaces={googleDriveWorkspaces}
          userEmail={googleUser?.email}
          connected={googleStatus === 'connected'}
          onClickWorkspace={handleClickWorkspace}
          onCreateSynced={() => handleCreateWorkspace('google-drive')}
          onConnectDrive={handleConnectDrive}
        />

        {selfhostServers.length > 0 && <Divider size="thinner" />}

        {selfhostServers.map((server, index) => (
          <FrameworkScope key={server.id} scope={server.scope}>
            <CloudWorkSpaceList
              server={server}
              workspaces={cloudWorkspaces.filter(
                ({ flavour }) => flavour === server.id
              )}
              onClickWorkspace={handleClickWorkspace}
            />
            {index !== selfhostServers.length - 1 && <Divider size="thinner" />}
          </FrameworkScope>
        ))}
      </main>
      <div className={styles.footer}>
        <button
          type="button"
          className={styles.createWorkspaceButton}
          data-testid="mobile-create-workspace-button"
          onClick={() => handleCreateWorkspace()}
        >
          <PlusIcon />
          <span>New Workspace</span>
        </button>
      </div>
    </div>
  );
};
