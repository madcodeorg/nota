import type { WorkbenchMeta } from '@nota/electron/main/shared-state-schema';
import { LiveData, Service } from '@nota/infra';

import type { DesktopApiService } from '../../desktop-api';
import type { PeekViewService } from '../../peek-view';
import type { WorkbenchService } from '../../workbench';

/**
 * Synchronize workbench state with state stored in main process
 */
export class DesktopStateSynchronizer extends Service {
  constructor(
    private readonly workbenchService: WorkbenchService,
    private readonly electronApi: DesktopApiService,
    private readonly peekViewService: PeekViewService
  ) {
    super();
    this.startSync();
  }

  startSync = () => {
    if (!BUILD_CONFIG.isElectron) {
      return;
    }

    const workbench = this.workbenchService.workbench;
    const appInfo = this.electronApi.appInfo;

    this.disposables.push(
      this.electronApi.events.ui.onTabAction(event => {
        if (
          event.type === 'open-in-split-view' &&
          event.payload.tabId === appInfo?.viewId
        ) {
          workbench.openAll({
            at: 'beside',
            show: false,
          });
        }

        if (
          event.type === 'separate-view' &&
          event.payload.tabId === appInfo?.viewId
        ) {
          const view = workbench.viewAt(event.payload.viewIndex);
          if (view) {
            workbench.close(view);
          }
        }

        if (
          event.type === 'activate-view' &&
          event.payload.tabId === appInfo?.viewId
        ) {
          workbench.active(event.payload.viewIndex);
        }
      })
    );

    this.disposables.push(
      this.electronApi.events.ui.onCloseView(() => {
        (async () => {
          if (await this.electronApi.handler.ui.isActiveTab()) {
            // close current view. stop if any one is successful
            // 1. peek view
            // 2. split view
            // 3. tab
            // 4. otherwise, hide the window
            if (this.peekViewService.peekView.show$.value?.value) {
              this.peekViewService.peekView.close();
            } else if (workbench.views$.value.length > 1) {
              workbench.close(workbench.activeView$.value);
            } else {
              const tabs = await this.electronApi.handler.ui.getTabsStatus();
              if (tabs.length > 1) {
                await this.electronApi.handler.ui.closeTab();
              } else {
                await this.electronApi.handler.ui.handleHideApp();
              }
            }
          }
        })().catch(console.error);
      })
    );

    this.disposables.push(
      this.electronApi.events.ui.onToggleRightSidebar(tabId => {
        if (tabId === appInfo?.viewId) {
          workbench.setSidebarOpen(!workbench.sidebarOpen$.value);
        }
      })
    );

    this.disposables.push(
      this.electronApi.events.ui.onTabGoToRequest(opts => {
        if (opts.tabId === appInfo?.viewId) {
          this.workbenchService.workbench.open(opts.to);
        }
      })
    );

    // sync workbench state with main process
    // Coalesce rapid location + title + icon updates into a single IPC per tick
    // so every note click sends 1 updateWorkbenchMeta instead of 3.
    let pendingMeta: Partial<WorkbenchMeta> | null = null;
    let lastSentViewsJson = '';
    let lastSentActiveIndex: number | undefined;

    const scheduleFlush = (patch: Partial<WorkbenchMeta>) => {
      if (pendingMeta) {
        Object.assign(pendingMeta, patch);
        return;
      }
      pendingMeta = patch;
      queueMicrotask(() => {
        const payload = pendingMeta;
        pendingMeta = null;
        if (!payload || !appInfo?.viewId) {
          return;
        }
        this.electronApi.handler.ui
          .updateWorkbenchMeta(appInfo.viewId, payload)
          .catch(console.error);
      });
    };

    const viewsSub = LiveData.computed(get => {
      return get(workbench.views$).map(view => {
        const location = get(view.location$);
        return {
          id: view.id,
          title: get(view.title$),
          iconName: get(view.icon$),
          path: {
            pathname: location.pathname,
            search: location.search,
            hash: location.hash,
          },
        };
      });
    }).subscribe(views => {
      if (!appInfo?.viewId) {
        return;
      }
      const nextJson = JSON.stringify(views);
      if (nextJson === lastSentViewsJson) {
        return;
      }
      lastSentViewsJson = nextJson;
      scheduleFlush({ views });
    });

    const activeViewIndexSub = workbench.activeViewIndex$.subscribe(
      activeViewIndex => {
        if (!appInfo?.viewId || activeViewIndex === lastSentActiveIndex) {
          return;
        }
        lastSentActiveIndex = activeViewIndex;
        scheduleFlush({ activeViewIndex });
      }
    );

    const basenameSub = workbench.basename$.subscribe(basename => {
      if (!appInfo?.viewId) {
        return;
      }

      scheduleFlush({ basename });
    });

    this.disposables.push(
      () => {
        pendingMeta = null;
      },
      () => viewsSub.unsubscribe(),
      () => activeViewIndexSub.unsubscribe(),
      () => basenameSub.unsubscribe()
    );
  };
}
