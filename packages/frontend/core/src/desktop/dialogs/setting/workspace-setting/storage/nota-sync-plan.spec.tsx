// @vitest-environment happy-dom
import { checkedBillingUrl } from '@nota/core/modules/nota-sync/billing';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { NotaSyncPlan } from './nota-sync-plan';

const sync = vi.hoisted(() => ({
  openBilling: vi.fn(),
  refreshQuota: vi.fn(),
  listSignedInDevices: vi.fn(),
  quota: {
    plan: 'free',
    usedBytes: 100,
    quotaBytes: 1024 ** 3,
    maxBlobBytes: 10 * 1024 ** 2,
    billing: {
      action: 'checkout',
      quotaBytes: 5 * 1024 ** 3,
      maxBlobBytes: 20 * 1024 ** 2,
    },
  },
}));

vi.mock('@nota/core/modules/nota-sync', () => ({ NotaSyncService: class {} }));
vi.mock('@nota/infra', () => ({
  useLiveData: () => sync.quota,
  useService: () => sync,
}));
vi.mock('@nota/component/ui/button', () => ({ Button: 'button' }));

beforeEach(() => {
  vi.stubGlobal('BUILD_CONFIG', { isWeb: true });
  sync.quota.plan = 'free';
  sync.quota.billing.action = 'checkout';
  sync.quota.usedBytes = 100;
  sync.refreshQuota.mockResolvedValue(undefined);
  sync.listSignedInDevices.mockResolvedValue([
    {
      current: true,
      signedInAt: '2026-12-10T12:00:00Z',
      deviceName: 'Nota Desktop',
    },
  ]);
  sync.openBilling.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('shows storage and refresh without an upgrade offer even when checkout is configured', async () => {
  render(<NotaSyncPlan busy={false} />);
  expect(screen.getByText(/100 B of 1\.00 GB used/)).toBeTruthy();
  expect(screen.getByText('Up to 10.0 MB per file')).toBeTruthy();
  expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('0');
  expect(
    screen.queryByText(/Plus|pricing|Stripe|subscription|coming soon/i)
  ).toBeNull();
  expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([
    'Refresh',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await waitFor(() => expect(sync.refreshQuota).toHaveBeenCalledTimes(2));
  expect(sync.openBilling).not.toHaveBeenCalled();
});

test('allows an existing subscriber to manage billing and recover from an unavailable portal', async () => {
  sync.quota.plan = 'plus';
  sync.quota.billing.action = 'portal';
  sync.openBilling.mockRejectedValueOnce(
    new Error('Billing is temporarily unavailable.')
  );
  render(<NotaSyncPlan busy={false} />);
  expect(screen.getByText('Nota Sync Plus')).toBeTruthy();
  window.dispatchEvent(new Event('focus'));
  await waitFor(() => expect(sync.refreshQuota).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
  expect(sync.openBilling).toHaveBeenCalledWith('portal');
  expect((await screen.findByRole('alert')).textContent).toContain(
    'unavailable'
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});

test.each(['isIOS', 'isAndroid'])(
  'hides billing actions on %s, including over-quota accounts',
  platform => {
    vi.stubGlobal('BUILD_CONFIG', { [platform]: true, isNative: true });
    sync.quota.billing.action = 'portal';
    sync.quota.usedBytes = sync.quota.quotaBytes + 1;
    render(<NotaSyncPlan busy={false} />);
    expect(screen.getByRole('status').textContent).toContain('still available');
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([
      'Refresh',
    ]);
    expect(screen.queryByText(/Stripe/)).toBeNull();
  }
);

test('storage stays visible when device listing is unavailable and Refresh retries both', async () => {
  sync.listSignedInDevices.mockResolvedValueOnce(null);
  render(<NotaSyncPlan busy={false} />);
  expect(await screen.findByText('Device list unavailable.')).toBeTruthy();
  expect(screen.getByRole('meter')).toBeTruthy();
  fireEvent.click(screen.getByText('Refresh'));
  expect(await screen.findByText('Nota Desktop')).toBeTruthy();
  expect(screen.getByText('This device')).toBeTruthy();
  expect(sync.refreshQuota).toHaveBeenCalledTimes(2);
});

test('rejects lookalike links and unexpected checkout destinations', () => {
  expect(
    checkedBillingUrl('checkout', 'https://checkout.stripe.com/c/pay/test')
  ).toContain('/c/pay/test');
  expect(
    checkedBillingUrl('portal', 'https://billing.stripe.com/p/test')
  ).toContain('/p/test');
  for (const url of [
    'javascript:alert(1)',
    'https://checkout.stripe.com.example.com',
    'https://checkout.stripe.com@evil.example',
    'http://checkout.stripe.com',
    'https://billing.stripe.com',
  ]) {
    expect(() => checkedBillingUrl('checkout', url)).toThrow('verify');
  }
});
