// @vitest-environment happy-dom
import { AboutGroup } from '@nota/core/mobile/dialogs/setting/about';
import { getUsageReportingEnabled, usageFeatures } from '@nota/track';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AboutAffine } from './index';

vi.mock('@nota/component/setting-components', () => ({
  SettingHeader: () => null,
  SettingRow: ({ children }: PropsWithChildren) => <div>{children}</div>,
  SettingWrapper: ({ children }: PropsWithChildren) => <div>{children}</div>,
}));
vi.mock('@nota/core/utils/channel', () => ({
  appIconMap: { canary: 'nota.svg' },
  appNames: { canary: 'Nota' },
}));
vi.mock('@nota/core/mobile/components/page-header', () => ({
  PageHeader: () => null,
}));
vi.mock('@nota/i18n', () => ({
  useI18n: () => new Proxy({}, { get: (_, key) => () => String(key) }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Nota project and legal links', () => {
  it('opens Nota source and support on GitHub and legal pages on thenota.app', () => {
    render(<AboutAffine onOpenSetup={vi.fn()} />);
    expect(
      screen.getAllByRole('link').map(link => link.getAttribute('href'))
    ).toEqual([
      'https://github.com/madcodeorg/nota',
      'https://github.com/madcodeorg/nota/issues/new/choose',
      'https://thenota.app/privacy.html',
      'https://thenota.app/terms.html',
    ]);
  });
});

describe('Optional usage reporting', () => {
  function renderSettings(
    distribution: 'desktop' | 'android',
    url = 'https://counts.example/v1/usage'
  ) {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      distribution,
      isAndroid: distribution === 'android',
      isMobileEdition: distribution === 'android',
      usageReportUrl: url,
    });
    const About = distribution === 'android' ? AboutGroup : AboutAffine;
    render(<About onOpenSetup={vi.fn()} />);
    return screen.getByRole<HTMLInputElement>('checkbox', {
      name: 'Share feature counts',
    });
  }

  it.each(['desktop', 'android'] as const)(
    'shows the destination and counts before opting in on %s',
    distribution => {
      const checkbox = renderSettings(distribution);
      expect(checkbox.checked).toBe(false);
      const summary = screen.getByText('What’s shared');
      const details = summary.closest('details')!;
      expect(details.open).toBe(false);
      fireEvent.click(summary);
      expect(details.open).toBe(true);
      expect(details.textContent).toContain('counts.example');
      expect(details.textContent).toContain(
        distribution === 'android' ? 'Android' : 'Desktop'
      );
      expect(
        screen.getAllByRole('listitem').map(item => item.textContent)
      ).toEqual(Object.values(usageFeatures));
      expect(getUsageReportingEnabled()).toBe(false);
      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(true);
      expect(getUsageReportingEnabled()).toBe(true);
      fireEvent.click(checkbox);
      expect(checkbox.checked).toBe(false);
      expect(getUsageReportingEnabled()).toBe(false);
    }
  );

  it('disables sharing in builds without a destination', () => {
    const checkbox = renderSettings('android', '');
    expect(checkbox.closest('fieldset')?.disabled).toBe(true);
    expect(checkbox.checked).toBe(false);
    expect(
      screen.getByText('Sharing is unavailable in this build.')
    ).toBeTruthy();
  });

  it('shows a failed save and keeps the switch off', () => {
    const checkbox = renderSettings('desktop');
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('Storage unavailable');
    });
    fireEvent.click(checkbox);
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t save');
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(checkbox.checked).toBe(true);
  });

  it('retries a failed opt-out without turning sharing back on', () => {
    const checkbox = renderSettings('android');
    fireEvent.click(checkbox);
    const remove = vi
      .spyOn(localStorage, 'removeItem')
      .mockImplementationOnce(() => {
        throw new Error('Storage unavailable');
      });
    fireEvent.click(checkbox);
    expect(screen.getByRole('alert').textContent).toContain(
      'off in this window'
    );
    expect(checkbox.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(remove).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(checkbox.checked).toBe(false);
    expect(getUsageReportingEnabled()).toBe(false);
  });
});
