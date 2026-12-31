import { ArrowRightSmallIcon } from '@blocksuite/icons/rc';
import { UsageReportingSetting } from '@nota/core/components/telemetry/usage-setting';
import { useI18n } from '@nota/i18n';
import { useContext, useEffect, useState } from 'react';

import { MobileAppContext } from '../../../modules/native-app';
import { SettingGroup } from '../group';
import { RowLayout } from '../row.layout';
import * as styles from '../style.css';

export const AboutGroup = ({ onOpenSetup }: { onOpenSetup: () => void }) => {
  const t = useI18n();
  const app = useContext(MobileAppContext);
  const [version, setVersion] = useState(BUILD_CONFIG.appVersion);

  useEffect(() => {
    if (!app) return;
    app.getInfo().then(
      info => setVersion(info.version || BUILD_CONFIG.appVersion),
      () => setVersion(BUILD_CONFIG.appVersion)
    );
  }, [app]);

  return (
    <SettingGroup
      title={t['com.affine.mobile.setting.about.title']()}
      data-testid="mobile-about"
    >
      <RowLayout label={t['com.affine.mobile.setting.about.appVersion']()}>
        {BUILD_CONFIG.isIOS ? hiddenVersionVariant(version) : version}
      </RowLayout>
      <button
        className={styles.setupAction}
        type="button"
        onClick={onOpenSetup}
      >
        <span className={styles.baseSettingItemName}>Mobile setup guide</span>
        <ArrowRightSmallIcon fontSize={22} aria-hidden />
      </button>
      <div className={styles.stackedSettingItem}>
        <UsageReportingSetting />
      </div>
    </SettingGroup>
  );
};

// 0.23.0-beta.1 -> 0.23.0
function hiddenVersionVariant(version: string) {
  return version.replace(/(\d+\.\d+\.\d+)(.*)/, '$1');
}
