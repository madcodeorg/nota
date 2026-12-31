import type { AccentColor } from '@nota/component';
import { ACCENT_PRESETS, DEFAULT_ACCENT_COLOR } from '@nota/component';
import { useAppSettingHelper } from '@nota/core/components/hooks/nota/use-app-setting-helper';
import { useTheme } from 'next-themes';

import { RowLayout } from '../row.layout';
import * as styles from './accent.css';

export const AccentColorSetting = () => {
  const { resolvedTheme } = useTheme();
  const { appSettings, updateSettings } = useAppSettingHelper();
  const current = appSettings.accentColor ?? DEFAULT_ACCENT_COLOR;
  const mode = resolvedTheme === 'dark' ? 'dark' : 'light';

  return (
    <RowLayout label="Accent color">
      <div
        className={styles.accentOptions}
        role="radiogroup"
        aria-label="Accent color"
      >
        {(Object.keys(ACCENT_PRESETS) as AccentColor[]).map(name => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={current === name}
            aria-label={ACCENT_PRESETS[name].label}
            title={ACCENT_PRESETS[name].label}
            className={styles.accentSwatch}
            data-selected={current === name}
            data-testid={`mobile-accent-color-${name}`}
            style={{ background: ACCENT_PRESETS[name][mode] }}
            onClick={() => updateSettings('accentColor', name)}
          />
        ))}
      </div>
    </RowLayout>
  );
};
