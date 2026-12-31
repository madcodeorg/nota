// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  openDialog: vi.fn(),
}));

vi.mock('@nota/component/ui/modal', () => ({
  Modal: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));
vi.mock('@nota/core/modules/dialogs', () => ({
  WorkspaceDialogService: class WorkspaceDialogService {},
}));
vi.mock('@nota/infra', () => ({
  useService: () => ({ open: mocks.openDialog }),
}));

import {
  shouldShowSyncAppsAnnouncement,
  SyncAppsAnnouncementDialog,
} from './index';

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('SyncAppsAnnouncementDialog', () => {
  test('shows announcement once and suppresses repeats', () => {
    expect(shouldShowSyncAppsAnnouncement()).toBe(true);
    expect(shouldShowSyncAppsAnnouncement()).toBe(false);
  });

  test('can replay the demo or dismiss without starting sync', () => {
    const onClose = vi.fn();
    const { container } = render(
      <SyncAppsAnnouncementDialog open onClose={onClose} />
    );
    const art = container.querySelector('svg[viewBox="0 0 600 294"]');
    expect(art).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Replay sync animation' })
    );
    expect(art?.isConnected).toBe(false);
    fireEvent.click(screen.getByTestId('sync-apps-announcement-dismiss'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocks.openDialog).not.toHaveBeenCalled();
  });

  test('returns to existing settings without opening a second copy', () => {
    const onClose = vi.fn();
    render(<SyncAppsAnnouncementDialog open inSettings onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set up sync' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocks.openDialog).not.toHaveBeenCalled();
  });

  test('announces both mobile apps and opens Backup & Sync on request', () => {
    const onClose = vi.fn();
    render(<SyncAppsAnnouncementDialog open onClose={onClose} />);
    expect(
      screen.getByRole('heading', { name: 'Nota goes mobile' })
    ).toBeTruthy();
    expect(screen.getByText(/iOS.*Android/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('sync-apps-announcement-setup'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.openDialog).toHaveBeenCalledWith('setting', {
      activeTab: 'workspace:storage',
    });
  });
});
