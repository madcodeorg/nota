// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

import { SyncLoading } from './sync-loading';

const { jumpToPage, pending, list, openDialog } = vi.hoisted(() => ({
  jumpToPage: vi.fn(),
  openDialog: vi.fn(),
  pending: vi.fn(),
  list: [{ id: 'original', flavour: 'local' }],
}));

vi.mock('@nota/component', () => ({
  Loading: () => null,
  SafeArea: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@nota/component/ui/button', () => ({ Button: 'button' }));
vi.mock('@nota/core/modules/dialogs', () => ({
  GlobalDialogService: { open: openDialog },
}));
vi.mock('@nota/core/components/hooks/use-navigate-helper', () => ({
  RouteLogic: { REPLACE: 'replace' },
  useNavigateHelper: () => ({ jumpToPage }),
}));
/* eslint-disable rxjs/finnish -- Match the service properties in these test doubles. */
vi.mock('@nota/core/modules/nota-sync', () => ({
  NotaSyncService: { pendingWorkspaceOpen$: { next: pending } },
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspacesService: { list: { workspaces$: list } },
}));
/* eslint-enable rxjs/finnish */
vi.mock('@nota/infra', () => ({
  useService: (service: unknown) => service,
  useLiveData: (value: unknown) => value,
}));

afterEach(() => {
  cleanup();
  list.splice(0, list.length, { id: 'original', flavour: 'local' });
  vi.useRealTimers();
  vi.clearAllMocks();
});

test('an empty device can leave a failed sync through the create dialog', () => {
  list.length = 0;
  render(<SyncLoading state="retrying" />);
  fireEvent.click(screen.getByText('Create workspace'));
  expect(openDialog).toHaveBeenCalledWith(
    'create-workspace',
    {},
    expect.any(Function)
  );
  expect(jumpToPage).not.toHaveBeenCalled();
});

test('first sync offers a way back to local notes only after a delay', async () => {
  vi.useFakeTimers();
  render(<SyncLoading />);
  expect(screen.getByRole('status').textContent).toBe('Syncing your notes…');
  expect(screen.queryByRole('button')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(15000));
  expect(jumpToPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Open local workspace'));
  expect(pending).toHaveBeenCalledWith(false);
  expect(jumpToPage).toHaveBeenCalledExactlyOnceWith(
    'original',
    'home',
    'replace'
  );
});

test('failed initial loads immediately expose retry and cancel the delay on exit', () => {
  vi.useFakeTimers();
  const view = render(<SyncLoading state="retrying" />);
  expect(screen.getByText(/Sync interrupted/)).toBeTruthy();
  expect(screen.getByText('Try again')).toBeTruthy();
  view.rerender(<SyncLoading state="storage-error" />);
  expect(screen.getByText(/Couldn’t open notes/)).toBeTruthy();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
