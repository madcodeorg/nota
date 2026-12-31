import { AccountIcon, ArrowRightSmallIcon } from '@blocksuite/icons/rc';
import { Avatar } from '@nota/component/ui/avatar';
import { useAccountDisplay } from '@nota/core/components/hooks/use-account-display';
import { NotaProfile } from '@nota/core/desktop/dialogs/setting/account-setting';
import { useState } from 'react';

import { SettingGroup } from '../group';
import * as settings from '../style.css';
import { SwipeDialog } from '../swipe-dialog';
import * as styles from './style.css';

export const UserProfile = ({
  initiallyOpen = false,
}: {
  initiallyOpen?: boolean;
}) => {
  const account = useAccountDisplay();
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <>
      <SettingGroup>
        <button
          type="button"
          className={styles.profile}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {account ? (
            <Avatar size={44} name={account.name} url={account.avatar} />
          ) : (
            <span className={styles.signInAvatar} aria-hidden="true">
              <AccountIcon />
            </span>
          )}
          <span className={styles.content}>
            <span className={styles.title}>
              {account?.name ?? 'Sign in to Nota'}
            </span>
            {account ? (
              <span className={styles.caption}>{account.email}</span>
            ) : null}
          </span>
          <ArrowRightSmallIcon className={styles.suffixIcon} aria-hidden />
        </button>
      </SettingGroup>
      <SwipeDialog title="Nota account" open={open} onOpenChange={setOpen}>
        <div className={settings.root}>
          <NotaProfile />
        </div>
      </SwipeDialog>
    </>
  );
};
