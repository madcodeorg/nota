/* eslint-disable rxjs/finnish */
// @vitest-environment happy-dom
import { currentSyncRelease } from '@nota/core/modules/nota-sync';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  providers: { syncSchemaVersion: 1 },
  remoteWorkspaces: [] as Array<{
    id: string;
    lastSyncAppVersion?: string | null;
    lastSyncDeviceName?: string | null;
  }>,
  workspace: {
    id: 'ws-sync-1',
    flavour: 'nota-sync',
    docCollection: {
      doc: { guid: 'ws-sync-1' },
      docs: new Map([['page-1', {}]]),
    },
    engine: {
      doc: {
        waitForUpdated: vi.fn(async () => undefined),
        storage: {
          isHistorySupported: vi.fn(async () => true),
          getDocTimestamps: vi.fn(async () => ({
            'ws-sync-1': new Date(),
            'page-1': new Date(),
          })),
          createCheckpoint: vi.fn(async (docId: string) => ({
            docId,
            bin: new Uint8Array([1]),
            timestamp: new Date(),
          })),
        },
      },
    },
  },
}));

vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('@nota/core/modules/nota-sync', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    NotaSyncService: class NotaSyncService {},
  };
});
vi.mock('@nota/infra', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useLiveData: (source: unknown) => source,
    useService: (service: { name: string }) =>
      service.name === 'WorkspaceService'
        ? { workspace: mocks.workspace }
        : {
            remoteWorkspaces$: mocks.remoteWorkspaces,
            providers$: mocks.providers,
          },
  };
});
vi.mock('@nota/component/ui/button', () => ({
  Button: ({
    variant: _variant,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) => (
    <button {...props} />
  ),
}));
vi.mock('@nota/component/ui/modal', () => ({
  Modal: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));

import { SyncSafetyPanel, SyncStorageGuideDialog } from './sync-safety-panel';

beforeEach(() => {
  localStorage.clear();
  mocks.providers.syncSchemaVersion = 1;
  mocks.remoteWorkspaces = [];
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SyncSafetyPanel & SyncStorageGuideDialog', () => {
  test.each([
    ['0.1.18-beta.10', '0.1.18'],
    ['0.1.18', '0.1.18-beta.5'],
    ['0.1.18-beta.9', '0.1.18-beta.10'],
  ])('keeps %s compatible with %s', (appVersion, lastSyncAppVersion) => {
    vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, appVersion });
    mocks.remoteWorkspaces = [{ id: 'ws-sync-1', lastSyncAppVersion }];
    render(<SyncSafetyPanel />);
    expect(currentSyncRelease()).toBe('0.1.18');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/last synced/).textContent).toContain(
      lastSyncAppVersion
    );
  });

  test('warns when Desktop and Mobile are on different app versions and saves local version checkpoints offline', async () => {
    mocks.remoteWorkspaces = [
      {
        id: 'ws-sync-1',
        lastSyncAppVersion: '9.9.9',
        lastSyncDeviceName: 'Nota iOS',
      },
    ];

    render(<SyncSafetyPanel />);

    expect(screen.getByTestId('version-mismatch-alert').textContent).toContain(
      '9.9.9'
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'Update this device'
    );
    fireEvent.click(screen.getByTestId('save-local-version-checkpoint'));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Saved locally');
    });
    expect(
      mocks.workspace.engine.doc.storage.createCheckpoint
    ).toHaveBeenCalledWith('page-1');
  });

  test('tells an upgraded client to update the other device instead of downgrading', () => {
    mocks.remoteWorkspaces = [
      {
        id: 'ws-sync-1',
        lastSyncAppVersion: '0.0.1',
        lastSyncDeviceName: 'Nota Android',
      },
    ];
    render(<SyncSafetyPanel />);
    expect(screen.getByRole('alert').textContent).toContain(
      'Update the other device'
    );
    expect(screen.getByRole('alert').textContent).not.toContain('Sync paused');
  });

  test('shows an incompatible server schema even before a first sync', () => {
    mocks.providers.syncSchemaVersion = 2;
    render(<SyncSafetyPanel />);
    expect(screen.getByRole('alert').textContent).toContain(
      'Update Nota on both devices'
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'keep editing locally'
    );
  });

  test('keeps guide access separate from saving a local version', () => {
    const onOpen = vi.fn();
    render(<SyncSafetyPanel onOpenGuideDialog={onOpen} />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Sync & storage guide' })
    );
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(
      mocks.workspace.engine.doc.storage.createCheckpoint
    ).not.toHaveBeenCalled();
  });

  test('does not report success if the storage cannot save versions', async () => {
    mocks.workspace.engine.doc.storage.isHistorySupported.mockResolvedValueOnce(
      false
    );
    render(<SyncSafetyPanel />);
    fireEvent.click(screen.getByTestId('save-local-version-checkpoint'));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'not supported'
    );
    expect(screen.getByRole('status').textContent).not.toContain(
      'Saved locally'
    );
  });

  test('shows the merged task, same-line caution and backup advice', () => {
    const onClose = vi.fn();
    render(<SyncStorageGuideDialog open onClose={onClose} />);

    expect(screen.getByText(/This device runs Nota/)).toBeTruthy();
    expect(screen.getByText(/Nota merges edits/)).toBeTruthy();
    expect(screen.getByText('Book a train to Paris')).toBeTruthy();
    expect(screen.getByText(/rewrite the same line/)).toBeTruthy();
    expect(screen.getByText(/Deletions sync too/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
