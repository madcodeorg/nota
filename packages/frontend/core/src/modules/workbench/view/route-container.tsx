import { Skeleton } from '@nota/component';
import { AffineErrorBoundary } from '@nota/core/components/affine/affine-error-boundary';
import { useService, useServiceOptional } from '@nota/infra';
import { Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import { Outlet } from 'react-router-dom';

import { DesktopApiService } from '../../desktop-api';
import { ViewService } from '../services/view';
import * as styles from './route-container.css';
import {
  ViewBodyLayoutContext,
  ViewBodyTarget,
  ViewHeaderTarget,
} from './view-islands';

export interface Props {
  route: {
    Component: React.ComponentType;
  };
}

const READY_FALLBACK_TIMEOUT = 3000;
const FALLBACK_ROW_WIDTHS = ['62%', '48%', '70%', '55%', '40%'];

const RouteFallback = () => (
  <div className={styles.routeFallback} aria-busy="true">
    <Skeleton variant="text" animation="wave" width={180} height={24} />
    {FALLBACK_ROW_WIDTHS.map(width => (
      <div key={width} className={styles.routeFallbackRow}>
        <Skeleton variant="text" animation="wave" width={width} height={12} />
      </div>
    ))}
  </div>
);

// Tells the main process this tab has real content so it can drop the shell
// view that covers it. Idempotent.
const useAppLayoutReady = () => {
  const desktopApi = useServiceOptional(DesktopApiService);
  const pinged = useRef(false);

  return useCallback(() => {
    if (pinged.current || !BUILD_CONFIG.isElectron) return;
    pinged.current = true;
    desktopApi?.handler.ui.pingAppLayoutReady().catch(console.error);
  }, [desktopApi]);
};

// Electron can pause animation frames until this signal attaches the tab.
const ReadyBeacon = ({ onReady }: { onReady: () => void }) => {
  useEffect(() => {
    onReady();
  }, [onReady]);

  return null;
};

export const RouteContainer = () => {
  const view = useService(ViewService).view;
  const pingReady = useAppLayoutReady();
  const hasBody = useRef(false);
  const layout = useMemo(
    () => ({
      hasBody,
      fallback: <RouteFallback />,
      ready: <ReadyBeacon onReady={pingReady} />,
    }),
    [pingReady]
  );
  const onDirectRouteReady = useCallback(() => {
    // ViewBody registers during layout and signals from inside its portal.
    if (!hasBody.current) pingReady();
  }, [pingReady]);

  // A route that fails or loads slowly must not leave the tab hidden.
  useEffect(() => {
    const timer = setTimeout(pingReady, READY_FALLBACK_TIMEOUT);
    return () => clearTimeout(timer);
  }, [pingReady]);

  return (
    <div className={styles.root}>
      {/* The always-visible sidebar rail owns the sidebar toggle. */}
      <div className={styles.header}>
        <ViewHeaderTarget
          viewId={view.id}
          className={styles.viewHeaderContainer}
        />
      </div>

      <AffineErrorBoundary>
        <ViewBodyLayoutContext.Provider value={layout}>
          <Suspense fallback={layout.fallback}>
            <Outlet />
            <ReadyBeacon onReady={onDirectRouteReady} />
          </Suspense>
        </ViewBodyLayoutContext.Provider>
      </AffineErrorBoundary>
      <ViewBodyTarget viewId={view.id} className={styles.viewBodyContainer} />
    </div>
  );
};
