// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { MobileAppContext } from '../../../modules/native-app';
import { UpdatesSettingGroup } from '../updates';
import { AboutGroup } from './index';

vi.mock('@nota/component', () => ({ Button: 'button' }));
vi.mock('@nota/core/components/mobile', () => ({
  ConfigModal: { Row: 'div', RowGroup: 'section' },
}));
vi.mock('@nota/core/components/telemetry/usage-setting', () => ({
  UsageReportingSetting: () => null,
}));
vi.mock('@nota/i18n', () => ({
  useI18n: () => ({
    'com.affine.mobile.setting.about.title': () => 'About',
    'com.affine.mobile.setting.about.appVersion': () => 'App version',
  }),
}));

afterEach(cleanup);

test('store settings show one native version and no updater', async () => {
  render(
    <MobileAppContext.Provider
      value={{
        getInfo: async () => ({ version: '2026.12.16' }),
        updates: null,
      }}
    >
      <AboutGroup onOpenSetup={vi.fn()} />
      <UpdatesSettingGroup />
    </MobileAppContext.Provider>
  );
  expect(await screen.findByText('2026.12.16')).toBeTruthy();
  expect(screen.getAllByTestId('setting-row')).toHaveLength(1);
  expect(screen.queryByTestId('mobile-updates')).toBeNull();
  expect(screen.getByText('Mobile setup guide')).toBeTruthy();
});

test('a private preview still offers its GitHub release link', () => {
  const snapshot = { phase: 'idle', nativeTarget: 'github' } as const;
  const updates = {
    snapshot: () => snapshot,
    subscribe: () => vi.fn(),
    workspaceReady: vi.fn(),
    check: vi.fn(),
    download: vi.fn(),
    openNativeUpdate: vi.fn(async () => {}),
  };
  render(
    <MobileAppContext.Provider value={{ getInfo: vi.fn(), updates }}>
      <UpdatesSettingGroup />
    </MobileAppContext.Provider>
  );
  screen.getByRole('button', { name: 'View releases' }).click();
  expect(updates.openNativeUpdate).toHaveBeenCalledOnce();
  expect(updates.check).not.toHaveBeenCalled();
});
