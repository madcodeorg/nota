import { AccountIcon, ArrowRightSmallIcon } from '@blocksuite/icons/rc';
import { Scrollable } from '@nota/component';
import { Avatar } from '@nota/component/ui/avatar';
import {
  type AccountDisplayInfo,
  useAccountDisplay,
} from '@nota/core/components/hooks/use-account-display';
import { NotaWordmark } from '@nota/core/components/nota-wordmark';
import type { SettingTab } from '@nota/core/modules/dialogs/constant';
import { useI18n } from '@nota/i18n';
import { track } from '@nota/track';
import clsx from 'clsx';
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  Suspense,
  useCallback,
  useMemo,
} from 'react';

import { useGeneralSettingList } from '../general-setting';
import { useWorkspaceSettingList } from '../workspace-setting';
import * as style from './style.css';

export type UserInfoProps = {
  account: AccountDisplayInfo;
  onAccountSettingClick: () => void;
  active?: boolean;
};

export const UserInfo = ({
  account,
  onAccountSettingClick,
  active,
}: UserInfoProps) => {
  return (
    <button
      type="button"
      data-testid="user-info-card"
      className={clsx(style.accountButton, {
        active: active,
      })}
      aria-current={active ? 'page' : undefined}
      onClick={onAccountSettingClick}
    >
      <Avatar size={32} name={account.name} url={account.avatar} />

      <div className="content">
        <div className="name-container">
          <div className="name" title={account.name}>
            {account.name}
          </div>
        </div>

        {account.email ? (
          <div className="email" title={account.email}>
            {account.email}
          </div>
        ) : null}
      </div>
    </button>
  );
};

const SignInButton = ({
  onClick,
  active,
}: {
  onClick: () => void;
  active: boolean;
}) => (
  <button
    type="button"
    className={clsx(style.accountButton, { active })}
    aria-current={active ? 'page' : undefined}
    onClick={onClick}
  >
    <span className={style.signInAvatar} aria-hidden="true">
      <AccountIcon />
    </span>
    <span className="name">Sign in to Nota</span>
    <ArrowRightSmallIcon className={style.accountArrow} aria-hidden="true" />
  </button>
);

type SettingSidebarItemProps = {
  isActive: boolean;
  icon: ReactNode;
  title: string;
  key: string;
  testId?: string;
  beta?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>;

const SettingSidebarItem = ({
  isActive,
  icon,
  title,
  testId,
  beta,
  ...props
}: SettingSidebarItemProps) => {
  return (
    <button
      type="button"
      {...props}
      title={title}
      data-testid={testId}
      aria-current={isActive ? 'page' : undefined}
      className={clsx(style.sidebarSelectItem, {
        active: isActive,
      })}
    >
      <div className={style.sidebarSelectItemIcon}>{icon}</div>
      <div className={style.sidebarSelectItemName}>{title}</div>
      {beta ? <div className={style.sidebarSelectItemBeta}>Beta</div> : null}
    </button>
  );
};

const SettingSidebarGroup = ({
  title,
  items,
}: {
  title: string;
  items: SettingSidebarItemProps[];
}) => {
  return (
    <div className={style.sidebarGroup}>
      <div className={style.sidebarSubtitle}>{title}</div>
      <div className={style.sidebarItemsWrapper}>
        {items.map(({ key, ...props }) => (
          <SettingSidebarItem key={key} {...props} />
        ))}
      </div>
    </div>
  );
};

export const SettingSidebar = ({
  activeTab,
  onTabChange,
}: {
  activeTab: SettingTab;
  onTabChange: (key: SettingTab) => void;
}) => {
  const t = useI18n();
  const account = useAccountDisplay();
  const generalList = useGeneralSettingList();
  const workspaceSettingList = useWorkspaceSettingList();
  const gotoTab = useCallback(
    (tab: SettingTab) => {
      track.$.settingsPanel.menu.openSettings({ to: tab });
      onTabChange(tab);
    },
    [onTabChange]
  );
  const onAccountSettingClick = useCallback(() => {
    track.$.settingsPanel.menu.openSettings({ to: 'account' });
    onTabChange('account');
  }, [onTabChange]);

  const groups = useMemo(() => {
    const res = [
      {
        key: 'setting:general',
        title: t['com.affine.settingSidebar.settings.general'](),
        items: generalList,
      },
      {
        key: 'setting:workspace',
        title: t['com.affine.settingSidebar.settings.workspace'](),
        items: workspaceSettingList,
      },
    ].map(group => {
      return {
        ...group,
        items: group.items.map(item => {
          return {
            ...item,
            isActive: item.key === activeTab,
            'data-event-arg': item.key,
            onClick: () => gotoTab(item.key),
          };
        }),
      };
    });
    return res;
  }, [activeTab, generalList, gotoTab, t, workspaceSettingList]);

  return (
    <div className={style.settingSlideBar} data-testid="settings-sidebar">
      <h2 className={style.brandHeader}>
        <NotaWordmark width={80} />
        <span className={style.sidebarTitle}>
          {t['com.affine.settingSidebar.title']()}
        </span>
      </h2>

      {account ? (
        <Suspense>
          <UserInfo
            account={account}
            onAccountSettingClick={onAccountSettingClick}
            active={activeTab === 'account'}
          />
        </Suspense>
      ) : (
        <SignInButton
          onClick={onAccountSettingClick}
          active={activeTab === 'account'}
        />
      )}

      <Scrollable.Root className={style.navScroll}>
        <Scrollable.Viewport>
          {groups.map(group => (
            <SettingSidebarGroup
              key={group.key}
              title={group.title}
              items={group.items}
            />
          ))}
          <Scrollable.Scrollbar />
        </Scrollable.Viewport>
      </Scrollable.Root>
    </div>
  );
};
