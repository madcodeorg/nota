import { SafeArea } from '@nota/component';
import { GlobalCacheService } from '@nota/core/modules/storage';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { useLiveData, useService } from '@nota/infra';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { useTabletShell } from '../../hooks/use-tablet-layout';
import { VirtualKeyboardService } from '../../modules/virtual-keyboard/services/virtual-keyboard';
import { cacheKey } from './constants';
import { tabs } from './data';
import * as styles from './styles.css';
import { TabItem } from './tab-item';

export const AppTabs = ({
  background,
  fixed = true,
  leadingAction,
  trailingActions,
}: {
  background?: string;
  fixed?: boolean;
  leadingAction?: React.ReactNode;
  trailingActions?: React.ReactNode;
}) => {
  const { isTablet } = useTabletShell();
  const virtualKeyboardService = useService(VirtualKeyboardService);
  const virtualKeyboardVisible = useLiveData(virtualKeyboardService.visible$);
  const workbench = useService(WorkbenchService).workbench;
  const location = useLiveData(workbench.location$);
  const globalCache = useService(GlobalCacheService).globalCache;

  // Sync active tab highlight whenever top-level route changes
  useEffect(() => {
    const pathname = location.pathname;
    if (pathname === '/home') {
      globalCache.set(cacheKey, 'home');
    } else if (
      pathname === '/all' ||
      pathname === '/trash' ||
      pathname.startsWith('/collection') ||
      pathname.startsWith('/tag')
    ) {
      globalCache.set(cacheKey, 'all');
    } else if (pathname === '/ai') {
      globalCache.set(cacheKey, 'ai');
    } else if (pathname.startsWith('/journals')) {
      globalCache.set(cacheKey, 'journal');
    }
  }, [globalCache, location.pathname]);

  if (isTablet) {
    return null;
  }

  const tab = (
    <SafeArea
      id="app-tabs"
      bottom
      className={styles.appTabs}
      bottomOffset={2}
      data-fixed={fixed}
      data-with-actions={leadingAction || trailingActions ? true : undefined}
      style={{
        ...(background
          ? assignInlineVars({
              [styles.appTabsBackground]: background,
            })
          : {}),
        visibility: virtualKeyboardVisible ? 'hidden' : 'visible',
      }}
    >
      {leadingAction}
      <div
        className={styles.appTabsInner}
        role="tablist"
        aria-label="Navigation"
      >
        {tabs.map(tab =>
          'to' in tab ? (
            <TabItem id={tab.key} key={tab.key} label={tab.label} to={tab.to}>
              <tab.Icon />
            </TabItem>
          ) : (
            <tab.custom key={tab.key} tab={tab} />
          )
        )}
      </div>
      {trailingActions}
    </SafeArea>
  );

  return fixed ? createPortal(tab, document.body) : tab;
};
