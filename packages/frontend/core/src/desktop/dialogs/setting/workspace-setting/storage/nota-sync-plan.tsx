import { Button } from '@nota/component/ui/button';
import {
  type NotaSyncDevice,
  NotaSyncService,
} from '@nota/core/modules/nota-sync';
import { canOpenBilling } from '@nota/core/modules/nota-sync/billing';
import { useLiveData, useService } from '@nota/infra';
import { useEffect, useEffectEvent, useState } from 'react';

import * as styles from './storage.css';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function NotaSyncPlan({ busy }: { busy: boolean }) {
  const sync = useService(NotaSyncService);
  const quota = useLiveData(sync.quota$);
  const [devices, setDevices] = useState<NotaSyncDevice[] | null>();
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [checkingStorage, setCheckingStorage] = useState(!quota);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plus = quota?.plan === 'plus';
  const canManageSubscription =
    quota?.billing?.action === 'portal' && canOpenBilling();
  const usedPct = quota
    ? Math.min(
        100,
        Math.round((100 * quota.usedBytes) / Math.max(1, quota.quotaBytes))
      )
    : 0;

  const loadAccount = useEffectEvent((signal: AbortSignal) => {
    sync
      .listSignedInDevices(signal)
      .then(list => {
        if (!signal.aborted) setDevices(list);
      })
      .catch(() => {
        if (!signal.aborted) setDevices(null);
      });
    setCheckingStorage(true);
    sync
      .refreshQuota()
      .catch(() => {
        if (!signal.aborted) setError('Could not refresh storage.');
      })
      .finally(() => {
        if (!signal.aborted) setCheckingStorage(false);
      });
  });

  useEffect(() => {
    const controller = new AbortController();
    loadAccount(controller.signal);
    return () => controller.abort();
  }, [refreshIndex]);

  function refresh() {
    setError(null);
    setRefreshIndex(index => index + 1);
  }

  // Pick up sign-ins on other devices and billing changes on return.
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  async function manageSubscription() {
    setError(null);
    setPending(true);
    try {
      await sync.openBilling('portal');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.planCard} data-testid="nota-sync-plan-card">
      <div className={styles.planHeader}>
        <h4 className={styles.planTitle}>Cloud storage</h4>
        {plus ? <span className={styles.pillSync}>Nota Sync Plus</span> : null}
      </div>
      {quota ? (
        <>
          <div className={styles.quotaMeta}>
            <span>
              {formatBytes(quota.usedBytes)} of {formatBytes(quota.quotaBytes)}{' '}
              used ({usedPct}%)
            </span>
            <span>Up to {formatBytes(quota.maxBlobBytes)} per file</span>
          </div>
          <div
            className={styles.quotaTrack}
            role="meter"
            aria-label="Cloud storage used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={usedPct}
          >
            <div
              className={styles.quotaFill}
              style={{ width: usedPct + '%' }}
            />
          </div>
          {quota.usedBytes >= quota.quotaBytes ? (
            <div className={styles.errorText} role="status">
              Storage is full. Your notes are still available.{' '}
              <a href="mailto:hello@madcode.ai">Contact Nota for help</a>.
            </div>
          ) : null}
        </>
      ) : (
        <span className={styles.subtleNote}>
          {checkingStorage ? 'Checking storage…' : 'Storage unavailable.'}
        </span>
      )}

      <h4 className={styles.planTitle}>Signed-in devices</h4>
      {devices?.length ? (
        <ul className={styles.deviceList}>
          {devices.map((device, index) => (
            <li className={styles.quotaMeta} key={device.signedInAt + index}>
              <span>{device.deviceName?.trim() || 'Unknown device'}</span>
              {device.current ? (
                <span className={styles.pillSync}>This device</span>
              ) : (
                <time dateTime={device.signedInAt}>
                  {new Date(device.signedInAt).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.subtleNote}>
          {devices === undefined
            ? 'Checking devices…'
            : 'Device list unavailable.'}
        </span>
      )}

      <div className={styles.upgradeRow}>
        {canManageSubscription ? (
          <Button
            disabled={pending || busy}
            onClick={() =>
              void manageSubscription().catch(() =>
                setError('Could not open your subscription.')
              )
            }
          >
            Manage subscription
          </Button>
        ) : null}
        <Button disabled={pending || busy} onClick={refresh}>
          Refresh
        </Button>
      </div>
      {error ? (
        <div role="alert" className={styles.errorText}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
