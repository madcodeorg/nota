import { GlobalCacheService } from '@nota/core/modules/storage';
import { WorkbenchLink } from '@nota/core/modules/workbench';
import { LiveData, useLiveData, useService } from '@nota/infra';
import { type PropsWithChildren, useCallback, useMemo } from 'react';

import { cacheKey } from './constants';
import * as styles from './styles.css';

export interface TabItemProps extends PropsWithChildren {
  id: string;
  label: string;
  to?: string;
  selectable?: boolean;
  onClick?: (isActive: boolean) => void;
}

export const TabItem = ({
  id,
  label,
  to,
  selectable = true,
  children,
  onClick,
}: TabItemProps) => {
  const globalCache = useService(GlobalCacheService).globalCache;
  const activeTabId$ = useMemo(
    () => LiveData.from(globalCache.watch(cacheKey), 'home'),
    [globalCache]
  );
  const activeTabId = useLiveData(activeTabId$) ?? 'home';

  const isActive = selectable && id === activeTabId;

  const handleClick = useCallback(() => {
    if (selectable) {
      globalCache.set(cacheKey, id);
    }
    onClick?.(isActive);
  }, [globalCache, id, isActive, onClick, selectable]);

  const props = {
    className: styles.tabItem,
    role: 'tab',
    'aria-label': label,
    'aria-selected': isActive,
    'data-active': isActive,
    onClick: handleClick,
  };
  const content = (
    <>
      <span className={selectable ? styles.icon : styles.create} aria-hidden>
        {children}
      </span>
      {selectable ? <span className={styles.label}>{label}</span> : null}
    </>
  );
  return to ? (
    <WorkbenchLink {...props} to={to} replaceHistory draggable={false}>
      {content}
    </WorkbenchLink>
  ) : (
    <button
      {...props}
      type="button"
      data-testid={selectable ? undefined : 'home-quick-new-page'}
    >
      {content}
    </button>
  );
};
