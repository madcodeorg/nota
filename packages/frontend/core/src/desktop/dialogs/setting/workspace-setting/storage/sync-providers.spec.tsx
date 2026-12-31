// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

const workspace = vi.hoisted(() => ({
  flavour: 'local',
  account: null as { email: string } | null,
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('@nota/core/modules/nota-sync', () => ({
  NotaSyncService: class NotaSyncService {},
}));
vi.mock('@nota/infra', () => ({
  useService: () => ({ workspace }),
  useLiveData: () => workspace.account,
}));
vi.mock('./google-drive', () => ({
  GoogleDriveStoragePanel: () => <button>Connect Google Drive</button>,
}));
vi.mock('./google-drive-maintenance', () => ({
  GoogleDriveMaintenancePanel: () => <button>Check Drive usage</button>,
}));
vi.mock('./nota-sync', () => ({
  NotaSyncStoragePanel: () => <input aria-label="Email" />,
}));

import { SyncProviders } from './sync-providers';

afterEach(() => {
  cleanup();
  workspace.flavour = 'local';
  workspace.account = null;
});

describe('SyncProviders', () => {
  test('distinguishes sign-in from syncing this workspace', () => {
    workspace.account = { email: 'alex@example.com' };
    const view = render(<SyncProviders />);
    fireEvent.click(screen.getByRole('button', { name: 'Nota Cloud' }));
    expect(screen.getByText('Local only · alex@example.com')).toBeTruthy();
    workspace.flavour = 'nota-sync';
    view.rerender(<SyncProviders />);
    expect(screen.getByText('alex@example.com')).toBeTruthy();
    expect(screen.queryByText(/Local only/)).toBeNull();
  });

  test('lets local users choose a provider and return without losing their input', () => {
    render(<SyncProviders />);
    const cloud = screen.getByRole('button', { name: 'Nota Cloud' });
    const drive = screen.getByRole('button', { name: 'Google Drive' });
    expect(cloud.getAttribute('aria-expanded')).toBe('false');
    expect(drive.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(cloud);
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.click(drive);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Connect Google Drive' })
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Check Drive usage' })
    ).toBeNull();

    fireEvent.click(cloud);
    expect(screen.getByDisplayValue('alex@example.com')).toBe(
      screen.getByRole('textbox')
    );
    fireEvent.click(cloud);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('opens the current provider on a synced workspace without offering an invalid second conversion', () => {
    workspace.flavour = 'google-drive';
    render(<SyncProviders />);
    expect(screen.queryByRole('button', { name: 'Nota Cloud' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Check Drive usage' })
    ).toBeTruthy();
  });
});
