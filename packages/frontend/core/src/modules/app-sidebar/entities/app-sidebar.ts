import { Entity, LiveData } from '@nota/infra';
import { map } from 'rxjs';

import type { AppSidebarState } from '../providers/storage';

enum APP_SIDEBAR_STATE {
  OPEN = 'open',
  WIDTH = 'width',
  ACTIVE_TAB = 'activeTab',
}

export const APP_SIDEBAR_MIN_WIDTH = 220;

export type AppSidebarTab = 'folders' | 'favorites' | 'tags' | 'collections';

const VALID_SIDEBAR_TABS = new Set<AppSidebarTab>([
  'folders',
  'favorites',
  'tags',
  'collections',
]);

function normalizeSidebarTab(value: unknown): AppSidebarTab {
  if (
    typeof value === 'string' &&
    VALID_SIDEBAR_TABS.has(value as AppSidebarTab)
  ) {
    return value as AppSidebarTab;
  }
  return 'folders';
}

export class AppSidebar extends Entity {
  constructor(private readonly appSidebarState: AppSidebarState) {
    super();
  }

  /**
   * whether the sidebar is open,
   * even if the sidebar is not open, hovering can show the floating sidebar
   */
  open$ = LiveData.from(
    this.appSidebarState
      .watch<boolean>(APP_SIDEBAR_STATE.OPEN)
      .pipe(map(value => value ?? true)),
    this.appSidebarState.get<boolean>(APP_SIDEBAR_STATE.OPEN) ?? true
  );

  width$ = LiveData.from(
    this.appSidebarState
      .watch<number>(APP_SIDEBAR_STATE.WIDTH)
      .pipe(map(value => Math.max(value ?? 320, APP_SIDEBAR_MIN_WIDTH))),
    Math.max(
      this.appSidebarState.get<number>(APP_SIDEBAR_STATE.WIDTH) ?? 320,
      APP_SIDEBAR_MIN_WIDTH
    )
  );

  activeTab$ = LiveData.from(
    this.appSidebarState
      .watch<AppSidebarTab>(APP_SIDEBAR_STATE.ACTIVE_TAB)
      .pipe(map(value => normalizeSidebarTab(value))),
    normalizeSidebarTab(
      this.appSidebarState.get<AppSidebarTab>(APP_SIDEBAR_STATE.ACTIVE_TAB)
    )
  );

  setActiveTab = (tab: AppSidebarTab) => {
    this.appSidebarState.set(APP_SIDEBAR_STATE.ACTIVE_TAB, tab);
  };

  /**
   * hovering can show the floating sidebar, without open it
   */
  hovering$ = new LiveData<boolean>(false);

  /**
   * prevent it from setting hovering once when the sidebar is closed
   */
  preventHovering$ = new LiveData<boolean>(false);

  /**
   * small screen mode, will disable hover effect
   */
  smallScreenMode$ = new LiveData<boolean>(false);
  resizing$ = new LiveData<boolean>(false);

  /**
   * hides the sidebar and page header while writing, kept for this session only
   */
  focusMode$ = new LiveData<boolean>(false);

  setFocusMode = (focusMode: boolean) => {
    this.focusMode$.next(focusMode);
  };

  toggleFocusMode = () => {
    this.setFocusMode(!this.focusMode$.value);
  };

  getCachedAppSidebarOpenState = () => {
    return this.appSidebarState.get<boolean>(APP_SIDEBAR_STATE.OPEN);
  };

  toggleSidebar = () => {
    this.setOpen(!this.open$.value);
  };

  setOpen = (open: boolean) => {
    this.appSidebarState.set(APP_SIDEBAR_STATE.OPEN, open);
    return;
  };

  setSmallScreenMode = (smallScreenMode: boolean) => {
    this.smallScreenMode$.next(smallScreenMode);
  };

  setHovering = (hoverFloating: boolean) => {
    this.hovering$.next(hoverFloating);
  };

  setPreventHovering = (preventHovering: boolean) => {
    this.preventHovering$.next(preventHovering);
  };

  setResizing = (resizing: boolean) => {
    this.resizing$.next(resizing);
  };

  setWidth = (width: number) => {
    this.appSidebarState.set(APP_SIDEBAR_STATE.WIDTH, width);
  };
}
