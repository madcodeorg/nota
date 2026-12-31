import { useI18n } from '@nota/i18n';

import { SettingGroup } from '../group';
import { AccentColorSetting } from './accent';
import { FontStyleSetting } from './font';
import { LanguageSetting } from './language';
import { ThemeSetting } from './theme';

export const AppearanceGroup = () => {
  const t = useI18n();
  return (
    <SettingGroup title={t['com.affine.mobile.setting.appearance.title']()}>
      <ThemeSetting />
      <AccentColorSetting />
      <FontStyleSetting />
      <LanguageSetting />
    </SettingGroup>
  );
};
