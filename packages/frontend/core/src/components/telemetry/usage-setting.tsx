import { Button, Switch } from '@nota/component';
import {
  getUsagePlatform,
  getUsageReportingEnabled,
  getUsageReportUrl,
  setUsageReportingEnabled,
  subscribeUsageReporting,
  usageFeatures,
} from '@nota/track';
import { useState, useSyncExternalStore } from 'react';

import * as styles from './usage-setting.css';

const platformNames = {
  android: 'Android',
  desktop: 'Desktop',
  ios: 'iOS',
  web: 'Web',
};

export function UsageReportingSetting() {
  const url = getUsageReportUrl();
  const enabled = useSyncExternalStore(
    subscribeUsageReporting,
    getUsageReportingEnabled,
    () => false
  );
  const [failedChoice, setFailedChoice] = useState<boolean>();

  function saveChoice(checked: boolean) {
    setFailedChoice(setUsageReportingEnabled(checked) ? undefined : checked);
  }

  return (
    <div className={styles.setting}>
      <fieldset className={styles.field} disabled={!url}>
        <Switch
          className={styles.control}
          disabled={!url}
          checked={!!url && enabled}
          onChange={saveChoice}
        >
          Share feature counts
        </Switch>
      </fieldset>
      {failedChoice !== undefined && (
        <div role="alert" className={styles.error}>
          {failedChoice
            ? 'Couldn’t save your choice.'
            : 'Sharing is off in this window. Couldn’t save it for next time.'}{' '}
          <Button variant="plain" onClick={() => saveChoice(failedChoice)}>
            Retry
          </Button>
        </div>
      )}
      {url ? (
        <>
          <div>Off by default on each device.</div>
          <details>
            <summary className={styles.summary}>What’s shared</summary>
            If enabled, Nota sends your platform (
            {platformNames[getUsagePlatform()]}) and the following counts to{' '}
            <strong>{new URL(url).hostname}</strong>.
            <ul className={styles.features}>
              {Object.entries(usageFeatures).map(([key, label]) => (
                <li key={key}>{label}</li>
              ))}
            </ul>
            Reports exclude content, account IDs and device IDs.
          </details>
        </>
      ) : (
        <div>Sharing is unavailable in this build.</div>
      )}
    </div>
  );
}
