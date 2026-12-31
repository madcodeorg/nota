import { OpenInNewIcon } from '@blocksuite/icons/rc';
import { Button } from '@nota/component';
import {
  SettingHeader,
  SettingRow,
  SettingWrapper,
} from '@nota/component/setting-components';
import { UsageReportingSetting } from '@nota/core/components/telemetry/usage-setting';
import { appIconMap, appNames } from '@nota/core/utils/channel';
import { NOTA_LINKS } from '@nota/core/utils/public-links';
import { useI18n } from '@nota/i18n';

import * as styles from './style.css';
import { UpdateSettings } from './updates';

export const AboutAffine = ({ onOpenSetup }: { onOpenSetup: () => void }) => {
  const t = useI18n();
  const channel = BUILD_CONFIG.appBuildType;
  const appIcon = appIconMap[channel];
  const appName = appNames[channel];

  return (
    <>
      <SettingHeader
        title={t['com.affine.aboutAFFiNE.title']()}
        data-testid="about-title"
      />
      <SettingWrapper title={t['com.affine.aboutAFFiNE.version.title']()}>
        <SettingRow
          name={appName}
          desc={BUILD_CONFIG.appVersion}
          className={styles.appImageRow}
        >
          <img src={appIcon} alt={appName} width={56} height={56} />
        </SettingRow>
        <SettingRow
          name={t['com.affine.aboutAFFiNE.version.editor.title']()}
          desc={BUILD_CONFIG.editorVersion}
        />
        <SettingRow name="Getting started">
          <Button data-testid="setup-panel-trigger" onClick={onOpenSetup}>
            Set up Nota
          </Button>
        </SettingRow>
      </SettingWrapper>
      {BUILD_CONFIG.isElectron ? <UpdateSettings /> : null}
      <SettingWrapper title="Privacy">
        <UsageReportingSetting />
      </SettingWrapper>
      <SettingWrapper title={t['com.affine.aboutAFFiNE.contact.title']()}>
        <a
          className={styles.link}
          rel="noreferrer"
          href={NOTA_LINKS.source}
          target="_blank"
        >
          {t['com.affine.aboutAFFiNE.contact.website']()}
          <OpenInNewIcon className="icon" />
        </a>
        <a
          className={styles.link}
          rel="noreferrer"
          href={`${NOTA_LINKS.issues}/new/choose`}
          target="_blank"
        >
          {t['com.affine.aboutAFFiNE.contact.community']()}
          <OpenInNewIcon className="icon" />
        </a>
      </SettingWrapper>
      <SettingWrapper title={t['com.affine.aboutAFFiNE.legal.title']()}>
        <a
          className={styles.link}
          rel="noreferrer"
          href={NOTA_LINKS.privacy}
          target="_blank"
        >
          {t['com.affine.aboutAFFiNE.legal.privacy']()}
          <OpenInNewIcon className="icon" />
        </a>
        <a
          className={styles.link}
          rel="noreferrer"
          href={NOTA_LINKS.terms}
          target="_blank"
        >
          {t['com.affine.aboutAFFiNE.legal.tos']()}
          <OpenInNewIcon className="icon" />
        </a>
      </SettingWrapper>
    </>
  );
};
