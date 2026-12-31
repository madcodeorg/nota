import { notify, useConfirmModal } from '@nota/component';
import {
  SettingHeader,
  SettingRow,
  SettingWrapper,
} from '@nota/component/setting-components';
import { Avatar } from '@nota/component/ui/avatar';
import { Button } from '@nota/component/ui/button';
import { useAccountDisplay } from '@nota/core/components/hooks/use-account-display';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';

import { NotaSyncStoragePanel } from '../workspace-setting/storage/nota-sync';
import * as styles from './style.css';

export function NotaProfile() {
  const account = useAccountDisplay();

  return (
    <SettingWrapper>
      {account ? (
        <div className={styles.profile}>
          <Avatar
            size={48}
            name={account.name}
            url={account.avatar}
            data-testid="user-setting-avatar"
          />
          <div className={styles.identity}>
            <strong>{account.name}</strong>
            <span>{account.email}</span>
          </div>
        </div>
      ) : null}
      <div className={styles.controls}>
        <NotaSyncStoragePanel embedded />
      </div>
    </SettingWrapper>
  );
}

function GoogleConnection() {
  const google = useService(GoogleAuthService);
  const status = useLiveData(google.session.status$);
  const user = useLiveData(google.session.userInfo$);
  const { openConfirmModal } = useConfirmModal();
  const connected = status === 'connected' && user;

  const disconnect = () => {
    openConfirmModal({
      title: 'Disconnect Google?',
      children:
        'Drive and Calendar will disconnect on this device. Local notes stay available.',
      confirmText: 'Disconnect',
      cancelText: 'Cancel',
      confirmButtonOptions: { variant: 'error' },
      onConfirm: () => google.disconnect(),
    });
  };

  const connect = () => {
    google.connect().catch(error => {
      notify.error({
        title: error instanceof Error ? error.message : String(error),
      });
    });
  };

  return (
    <SettingWrapper>
      <SettingRow
        name="Google Drive & Calendar"
        desc={
          connected
            ? user.email
            : google.configured
              ? undefined
              : 'Unavailable in this build.'
        }
        className={styles.connection}
      >
        {connected ? (
          <Button onClick={disconnect}>Disconnect Google</Button>
        ) : (
          <Button
            loading={status === 'connecting'}
            disabled={!google.configured || status === 'connecting'}
            onClick={connect}
          >
            Connect Google Drive
          </Button>
        )}
      </SettingRow>
    </SettingWrapper>
  );
}

export const AccountSetting = () => {
  const t = useI18n();
  return (
    <>
      <SettingHeader
        title={t['com.affine.setting.account']()}
        data-testid="account-title"
      />
      <NotaProfile />
      <GoogleConnection />
    </>
  );
};
