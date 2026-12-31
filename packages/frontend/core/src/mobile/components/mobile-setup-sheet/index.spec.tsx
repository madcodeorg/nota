// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  openDialog: vi.fn(),
}));

vi.mock(
  '@nota/core/desktop/components/sync-apps-announcement/illustration',
  () => ({
    SyncIllustration: () => <div data-testid="sync-illustration" />,
  })
);
vi.mock('@nota/component/ui/modal', () => ({
  Modal: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));
vi.mock(
  '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-providers',
  () => ({
    SyncProviders: () => (
      <div data-testid="mock-nota-sync-panel">Nota Sync Panel</div>
    ),
  })
);
vi.mock(
  '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-safety-panel',
  () => ({
    SyncSafetyPanel: () => (
      <div data-testid="mock-sync-safety-panel">Sync Safety Panel</div>
    ),
    SyncConflictRulesList: () => (
      <div data-testid="mock-conflict-rules">
        Who saves first &amp; same-line edits
      </div>
    ),
  })
);
vi.mock('@nota/core/modules/dialogs', () => ({
  WorkspaceDialogService: class WorkspaceDialogService {},
}));
vi.mock('@nota/core/modules/nota-sync', () => ({
  currentAppVersion: () => '0.26.5',
}));
vi.mock('@nota/infra', () => ({
  useService: () => ({ open: mocks.openDialog }),
}));

import { MobileSetupDialog, shouldShowMobileSetup } from './index';

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('MobileSetupDialog', () => {
  test('shows once on mobile first launch and remembers dismissal', () => {
    expect(shouldShowMobileSetup()).toBe(true);
    expect(shouldShowMobileSetup()).toBe(false);
  });

  test('walks through same-version notice, optional sync login, and backup/import/conflict rules', () => {
    const onClose = vi.fn();
    render(<MobileSetupDialog open onClose={onClose} />);

    expect(screen.getByTestId('sync-illustration')).toBeTruthy();
    expect(screen.getByText(/on this device without an account/)).toBeTruthy();
    expect(screen.queryByTestId('mock-nota-sync-panel')).toBeNull();

    fireEvent.click(screen.getByTestId('mobile-setup-next'));
    expect(screen.getByText(/Sync is optional/)).toBeTruthy();
    expect(
      screen.getByText(/same Nota version on both devices \(v0\.26\.5\)/)
    ).toBeTruthy();
    expect(screen.getByTestId('mock-nota-sync-panel')).toBeTruthy();

    fireEvent.click(screen.getByTestId('mobile-setup-next'));
    expect(
      screen.getByRole('heading', { name: 'Import & backup' })
    ).toBeTruthy();
    expect(screen.getByTestId('mock-sync-safety-panel')).toBeTruthy();
    const disclosure = screen.getByText('How do offline edits merge?');
    expect(disclosure.closest('details')?.open).toBe(false);
    fireEvent.click(disclosure);
    expect(disclosure.closest('details')?.open).toBe(true);
    expect(screen.getByTestId('mock-conflict-rules')).toBeTruthy();

    fireEvent.click(screen.getByTestId('mobile-setup-import'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.openDialog).toHaveBeenCalledWith('import', undefined);
  });

  test('goes back, skips and always reopens at the introduction', () => {
    const onClose = vi.fn();
    const { rerender } = render(<MobileSetupDialog open onClose={onClose} />);
    fireEvent.click(screen.getByTestId('mobile-setup-next'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('sync-illustration')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mobile-setup-next'));
    fireEvent.click(screen.getByTestId('mobile-setup-skip'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocks.openDialog).not.toHaveBeenCalled();
    rerender(<MobileSetupDialog open={false} onClose={onClose} />);
    rerender(<MobileSetupDialog open onClose={onClose} />);
    expect(screen.getByTestId('sync-illustration')).toBeTruthy();
  });
});
