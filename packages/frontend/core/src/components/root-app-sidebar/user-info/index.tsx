import {
  Avatar,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  type MenuProps,
  useConfirmModal,
} from '@nota/component';
import {
  type AccountDisplayInfo,
  useAccountDisplay,
} from '@nota/core/components/hooks/use-account-display';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import {
  GoogleAuthService,
  type GoogleUserInfo,
} from '@nota/core/modules/google-auth';
import { useLiveData, useService } from '@nota/infra';
import { useCallback } from 'react';
import { LuUserRound } from 'react-icons/lu';

import { Account } from './account';
import * as styles from './index.css';
import { UnknownUserIcon } from './unknow-user';

export default function UserInfo({
  size = 20,
  showName = false,
}: {
  size?: number;
  showName?: boolean;
}) {
  const account = useAccountDisplay();
  if (showName) {
    if (!account) return <SignInButton />;
    return (
      <Menu items={<OperationMenu />} contentOptions={menuContentOptions}>
        <button
          type="button"
          aria-label={'Nota account, ' + account.email}
          className={styles.profile}
          data-testid="sidebar-user-avatar"
        >
          <Avatar size={size} name={account.name} url={account.avatar} />
          <span className={styles.name}>{account.name || account.email}</span>
        </button>
      </Menu>
    );
  }
  return account ? (
    <AuthorizedUserInfo account={account} size={size} />
  ) : (
    <UnauthorizedUserInfo size={size} />
  );
}

const SignInButton = () => {
  const dialogs = useService(WorkspaceDialogService);
  return (
    <button
      type="button"
      className={styles.profile}
      data-testid="sidebar-user-avatar"
      onClick={() => dialogs.open('setting', { activeTab: 'account' })}
    >
      <span className={styles.emptyAvatar}>
        <LuUserRound size={16} aria-hidden />
      </span>
      <span className={styles.name}>Sign in to Nota</span>
    </button>
  );
};

const menuContentOptions: MenuProps['contentOptions'] = {
  className: styles.operationMenu,
};
const AuthorizedUserInfo = ({
  account,
  size,
}: {
  account: AccountDisplayInfo;
  size: number;
}) => {
  return (
    <Menu items={<OperationMenu />} contentOptions={menuContentOptions}>
      <IconButton
        aria-label={`Nota account, ${account.email}`}
        data-testid="sidebar-user-avatar"
        variant="plain"
        size={size}
        style={{ padding: 0, width: size, height: size }}
        withoutHover
      >
        <Avatar size={size} name={account.name} url={account.avatar} />
      </IconButton>
    </Menu>
  );
};

const UnauthorizedUserInfo = ({ size }: { size: number }) => {
  const dialogs = useService(WorkspaceDialogService);
  return (
    <IconButton
      aria-label="Sign in to Nota"
      onClick={() => dialogs.open('setting', { activeTab: 'account' })}
      data-testid="sidebar-user-avatar"
      variant="plain"
      size="20"
      style={{ width: size, height: size }}
    >
      <UnknownUserIcon />
    </IconButton>
  );
};

const GoogleDriveMenuItem = () => {
  const googleAuthService = useService(GoogleAuthService);
  const { openConfirmModal } = useConfirmModal();
  const status = useLiveData(googleAuthService.session.status$);
  const userInfo = useLiveData(
    googleAuthService.session.userInfo$
  ) as GoogleUserInfo | null;

  const handleConnect = useCallback(() => {
    googleAuthService.connect().catch((err: unknown) => {
      console.error('[GoogleDriveMenuItem] connect failed', err);
    });
  }, [googleAuthService]);

  const handleDisconnect = useCallback(() => {
    openConfirmModal({
      title: 'Disconnect Google?',
      children:
        'Drive and Calendar will disconnect on this device. Local notes stay available.',
      confirmText: 'Disconnect',
      cancelText: 'Cancel',
      confirmButtonOptions: { variant: 'error' },
      onConfirm: () => googleAuthService.disconnect(),
    });
  }, [googleAuthService, openConfirmModal]);

  if (status === 'connected' && userInfo) {
    return (
      <>
        <MenuItem data-testid="sidebar-google-drive-connected" disabled>
          Google Drive &amp; Calendar: {userInfo.email}
        </MenuItem>
        <MenuItem
          data-testid="sidebar-google-drive-disconnect"
          onClick={handleDisconnect}
        >
          Disconnect Google
        </MenuItem>
      </>
    );
  }

  return (
    <MenuItem
      data-testid="sidebar-google-drive-connect"
      onClick={handleConnect}
      disabled={!googleAuthService.configured || status === 'connecting'}
    >
      {status === 'connecting'
        ? 'Connecting…'
        : 'Connect Google Drive & Calendar'}
    </MenuItem>
  );
};

const OperationMenu = () => {
  const dialogs = useService(WorkspaceDialogService);
  return (
    <>
      <Account />
      <MenuItem
        data-testid="workspace-modal-account-settings-option"
        onClick={() => dialogs.open('setting', { activeTab: 'account' })}
      >
        Account settings
      </MenuItem>
      <Divider />
      <GoogleDriveMenuItem />
    </>
  );
};
