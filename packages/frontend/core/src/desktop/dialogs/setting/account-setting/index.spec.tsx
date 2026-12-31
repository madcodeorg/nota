// @vitest-environment happy-dom
import { SignInPanel } from '@nota/core/components/sign-in';
import { useRestoredSync } from '@nota/core/components/sign-in/use-restored-sync';
import { UserProfile } from '@nota/core/mobile/dialogs/setting/user-profile';
import type { NotaSyncUser } from '@nota/core/modules/nota-sync';
import type { Workspace } from '@nota/core/modules/workspace';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { AccountSetting } from '.';

/* eslint-disable rxjs/finnish -- Match the service properties in these test doubles. */
const { sync, google, confirm, jumpToPage, transformLocalToCloud } = vi.hoisted(
  () => ({
    jumpToPage: vi.fn(),
    transformLocalToCloud: vi.fn(),
    sync: {
      pendingWorkspaceOpen$: {
        value: false,
        next(value: boolean) {
          this.value = value;
        },
      },
      status$: { value: 'signed-out' },
      user$: { value: null as NotaSyncUser | null },
      pendingRecoveryKey$: { value: null as string | null },
      quota$: {
        value: { usedBytes: 1024, quotaBytes: 4096, maxBlobBytes: 2048 },
      },
      refreshQuota: vi.fn().mockResolvedValue(null),
      listSignedInDevices: vi.fn().mockResolvedValue([
        {
          deviceName: 'Nota Android',
          current: true,
          signedInAt: '2026-12-10T10:20:00Z',
        },
        {
          deviceName: 'Nota Desktop',
          current: false,
          signedInAt: '2026-12-09T10:20:00Z',
        },
      ]),
      remoteWorkspaces$: { value: [] as { id: string }[] },
      getWorkspaceKey: vi.fn(() => new Uint8Array(32)),
      providers$: {
        value: { emailPassword: true, googleOAuth: true, accountUnlock: true },
      },
      accountUnlockEnabled$: { value: false },
      hasAccountUnlock: vi.fn(),
      pauseApprovalChecks: vi.fn(),
      error$: { value: null, next: vi.fn() },
      loginWithEmail: vi.fn(),
      retryAccountSync: vi.fn(),
      canEnableAccountUnlock$: { value: false },
      enableAccountUnlock: vi.fn(),
      signInWithGoogle: vi.fn(),
      signOut: vi.fn(),
    },
    google: {
      configured: true,
      session: {
        status$: { value: 'disconnected' },
        userInfo$: { value: null as { email: string } | null },
      },
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
    },
    confirm: vi.fn(),
  })
);
/* eslint-enable rxjs/finnish */

vi.mock('react-router-dom', () => ({ useLocation: () => window.location }));
vi.mock('@nota/core/modules/nota-sync', () => ({ NotaSyncService: sync }));
vi.mock('@nota/core/modules/nota-sync/services/nota-sync', () => ({
  FirstWorkspaceExistsError: class extends Error {},
}));
vi.mock('@nota/core/modules/workspace', () => ({ WorkspaceService: {} }));
vi.mock('@nota/core/modules/workspace/services/transform', () => ({
  WorkspaceTransformService: { transformLocalToCloud },
}));
vi.mock('@nota/core/modules/workspace-engine/impls/nota-sync', () => ({
  NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL: 'nota-sync-workspace-changed',
  getNotaSyncWorkspaceOwner: () => 'nota-id',
  getNotaSyncWorkspaceBlobMode: () => 'nota-s3',
  getDefaultNotaSyncBlobMode: () => 'nota-s3',
  setDefaultNotaSyncBlobMode: vi.fn(),
  registerNotaSyncWorkspaces: (_owner: string, list: unknown[]) => list,
  isNotaSyncWorkspacePaused: () => false,
}));
vi.mock('@nota/core/components/hooks/use-navigate-helper', () => ({
  RouteLogic: { REPLACE: 'replace' },
  useNavigateHelper: () => ({ jumpToPage }),
}));
vi.mock('@nota/core/modules/google-auth', () => ({
  GoogleAuthService: google,
}));
vi.mock('@nota/infra', () => ({
  useService: (service: unknown) => service,
  useServiceOptional: () => undefined,
  useLiveData: (data?: { value: unknown }) => data?.value,
}));
vi.mock('@nota/i18n', () => ({
  useI18n: () => ({ 'com.affine.setting.account': () => 'Account' }),
}));
vi.mock('@nota/component', () => ({
  notify: { error: vi.fn() },
  useConfirmModal: () => ({ openConfirmModal: confirm }),
}));
vi.mock('@nota/component/ui/avatar', () => ({
  Avatar: ({ name, url }: { name: string; url?: string }) => (
    <img alt={name} src={url ?? undefined} />
  ),
}));
vi.mock('@nota/core/mobile/dialogs/setting/group', () => ({
  SettingGroup: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock('@nota/core/mobile/dialogs/setting/swipe-dialog', () => ({
  SwipeDialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));

const account = {
  id: 'nota-id',
  email: 'alex@example.com',
  displayName: null,
  avatarUrl: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  sync.pendingWorkspaceOpen$.value = false;
  localStorage.clear();
  sync.status$.value = 'signed-out';
  sync.user$.value = null;
  sync.remoteWorkspaces$.value = [];
  sync.pendingRecoveryKey$.value = null;
  sync.canEnableAccountUnlock$.value = false;
  sync.accountUnlockEnabled$.value = false;
  google.session.status$.value = 'disconnected';
  google.session.userInfo$.value = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('restoring a saved account hides sign-in until the account is ready', () => {
  sync.user$.value = account;
  render(<AccountSetting />);
  expect(screen.getByText('Opening your account…')).toBeTruthy();
  expect(screen.queryByLabelText('Email address')).toBeNull();
  expect(screen.queryByText('Signed-in devices')).toBeNull();
  expect(sync.listSignedInDevices).not.toHaveBeenCalled();
});

test('email sign-in shows the Nota profile before Drive is connected', async () => {
  const view = render(<AccountSetting />);
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: account.email },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'test-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(sync.loginWithEmail).toHaveBeenCalledOnce());
  expect(google.connect).not.toHaveBeenCalled();
  sync.status$.value = 'unlocked';
  sync.user$.value = account;
  view.rerender(<AccountSetting />);
  expect(screen.getByText('alex')).toBeTruthy();
  expect(screen.getByText(account.email)).toBeTruthy();
  expect(screen.queryByText('Start Sync')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
  expect(google.connect).toHaveBeenCalledOnce();
  expect(sync.signInWithGoogle).not.toHaveBeenCalled();
});

test('a Drive connection alone never authenticates Nota or replaces a locked profile', async () => {
  google.session.status$.value = 'connected';
  google.session.userInfo$.value = { email: 'drive@example.org' };
  const view = render(<AccountSetting />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
  await waitFor(() =>
    expect(sync.signInWithGoogle).toHaveBeenCalledExactlyOnceWith(true)
  );
  expect(google.connect).not.toHaveBeenCalled();
  sync.status$.value = 'signed-in-locked';
  sync.user$.value = {
    ...account,
    displayName: 'Alex Doe',
    avatarUrl: 'https://example.com/photo',
  };
  view.rerender(<AccountSetting />);
  expect(screen.getByAltText('Alex Doe').getAttribute('src')).toBe(
    'https://example.com/photo'
  );
  expect(screen.getByText(account.email)).toBeTruthy();
  expect(screen.getByText('drive@example.org')).toBeTruthy();
  expect(screen.getByText('Unlock your notes')).toBeTruthy();
  expect(screen.queryByText('Add this device')).toBeNull();
  expect(screen.queryByText('Unlock encrypted sync')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
  confirm.mock.calls[0][0].onConfirm();
  expect(google.disconnect).toHaveBeenCalledOnce();
  expect(sync.signOut).not.toHaveBeenCalled();
});

test.each([true, false])(
  'restored account opens late notes once from Home (mobile %s)',
  mobile => {
    vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isMobileEdition: mobile });
    sync.user$.value = account;
    sync.status$.value = 'unlocked';
    sync.pendingWorkspaceOpen$.value = true;
    history.replaceState(null, '', '/workspace/local/home');
    function Screen({ id }: { id: string }) {
      useRestoredSync({
        id,
        flavour: id === 'local' ? 'local' : 'nota-sync',
      } as Workspace);
      return null;
    }
    const view = render(<Screen id="local" />);
    expect(jumpToPage).not.toHaveBeenCalled();
    sync.remoteWorkspaces$.value = [{ id: 'synced' }];
    view.rerender(<Screen id="local" />);
    expect(jumpToPage).toHaveBeenCalledExactlyOnceWith(
      'synced',
      'home',
      'replace'
    );
    view.rerender(<Screen id="synced" />);
    sync.pendingWorkspaceOpen$.value = true;
    view.rerender(<Screen id="local" />);
    expect(jumpToPage).toHaveBeenCalledOnce();
    expect(transformLocalToCloud).not.toHaveBeenCalled();
    history.replaceState(null, '', '/');
  }
);

test('restoring sync never interrupts a link to a local note', () => {
  sync.user$.value = account;
  sync.status$.value = 'unlocked';
  sync.pendingWorkspaceOpen$.value = true;
  sync.remoteWorkspaces$.value = [{ id: 'synced' }];
  history.replaceState(null, '', '/workspace/local/note');
  function Screen() {
    useRestoredSync({ id: 'local', flavour: 'local' } as Workspace);
    return null;
  }
  render(<Screen />);
  expect(jumpToPage).not.toHaveBeenCalled();
  expect(sync.pendingWorkspaceOpen$.value).toBe(false);
  history.replaceState(null, '', '/');
});

test('mobile rechecks an older account and opens its workspace after another device enables sync', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isMobileEdition: true });
  sync.user$.value = account;
  sync.status$.value = 'signed-in-locked';
  sync.hasAccountUnlock
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  sync.retryAccountSync.mockImplementationOnce(() => {
    sync.status$.value = 'unlocked';
    sync.remoteWorkspaces$.value = [{ id: 'existing' }];
  });
  render(<UserProfile initiallyOpen />);
  expect(screen.queryByLabelText('Sync passphrase')).toBeNull();
  expect(screen.queryByLabelText('Recovery key')).toBeNull();
  expect(screen.queryByText('Show pairing QR code')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(20000));
  expect(sync.hasAccountUnlock).toHaveBeenCalledTimes(2);
  expect(sync.retryAccountSync).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(jumpToPage).toHaveBeenCalledExactlyOnceWith(
    'existing',
    'home',
    'replace'
  );
  expect(transformLocalToCloud).not.toHaveBeenCalled();
});

test('approval alone never copies local content to an empty account', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('currentWorkspace', { id: 'local', flavour: 'local' });
  sync.user$.value = account;
  sync.status$.value = 'signed-in-locked';
  sync.hasAccountUnlock.mockResolvedValueOnce(true);
  sync.retryAccountSync.mockImplementationOnce(() => {
    sync.status$.value = 'unlocked';
  });
  const view = render(<AccountSetting />);
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.retryAccountSync).toHaveBeenCalledOnce();
  view.rerender(<AccountSetting />);
  expect(transformLocalToCloud).not.toHaveBeenCalled();
  expect(jumpToPage).not.toHaveBeenCalled();
  transformLocalToCloud.mockResolvedValueOnce({
    id: 'created',
    flavour: 'nota-sync',
  });
  await act(async () => {
    fireEvent.click(screen.getByText('Sync this workspace'));
  });
  expect(transformLocalToCloud).toHaveBeenCalledOnce();
  expect(jumpToPage).toHaveBeenCalledWith('created', 'home', 'replace');
});

test('a collapsed panel skips approval checks and closing cancels a pending check', async () => {
  vi.useFakeTimers();
  sync.user$.value = account;
  sync.status$.value = 'signed-in-locked';
  const view = render(
    <div hidden>
      <AccountSetting />
    </div>
  );
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.hasAccountUnlock).not.toHaveBeenCalled();
  const pending = Promise.withResolvers<boolean>();
  sync.hasAccountUnlock.mockReturnValueOnce(pending.promise);
  view.rerender(
    <div>
      <AccountSetting />
    </div>
  );
  await act(() => vi.advanceTimersByTimeAsync(10000));
  const signal = sync.hasAccountUnlock.mock.calls[0][0];
  view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve(true));
  expect(sync.retryAccountSync).not.toHaveBeenCalled();
});

test('collapsing settings while unlocking prevents navigation', async () => {
  vi.useFakeTimers();
  sync.user$.value = account;
  sync.status$.value = 'signed-in-locked';
  sync.hasAccountUnlock.mockResolvedValueOnce(true);
  const pending = Promise.withResolvers<void>();
  sync.retryAccountSync.mockReturnValueOnce(pending.promise);
  const panel = (hidden: boolean) => (
    <div hidden={hidden}>
      <AccountSetting />
    </div>
  );
  const view = render(panel(false));
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.retryAccountSync).toHaveBeenCalledOnce();
  view.rerender(panel(true));
  sync.remoteWorkspaces$.value = [{ id: 'remote' }];
  sync.status$.value = 'unlocked';
  await act(async () => pending.resolve());
  expect(jumpToPage).not.toHaveBeenCalled();
});

test('only the foreground mobile dialog checks approval, pausing during recovery', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isMobileEdition: true });
  sync.user$.value = account;
  sync.status$.value = 'signed-in-locked';
  sync.hasAccountUnlock.mockResolvedValue(false);
  render(
    <div role="dialog">
      <AccountSetting />
    </div>
  );
  const profile = render(<UserProfile initiallyOpen />);
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.hasAccountUnlock).toHaveBeenCalledOnce();
  fireEvent.click(within(profile.container).getByText('Recovery options'));
  expect(screen.getByText('Device approval paused')).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.hasAccountUnlock).toHaveBeenCalledOnce();
  profile.unmount();
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(sync.hasAccountUnlock).toHaveBeenCalledTimes(2);
});

test('an unlocked phone can enable account sync on its own', async () => {
  sync.user$.value = account;
  sync.status$.value = 'unlocked';
  sync.canEnableAccountUnlock$.value = true;
  render(<UserProfile initiallyOpen />);
  expect(screen.getByText(/allows Nota Cloud to decrypt/)).toBeTruthy();
  expect(sync.enableAccountUnlock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Add a device'));
  await screen.findByText(/Approved. Open Nota/);
  expect(sync.enableAccountUnlock).toHaveBeenCalledOnce();
});

test.each([true, false])(
  'profile shows storage, devices and workspace controls on mobile=%s',
  async mobile => {
    vi.stubGlobal('currentWorkspace', { id: 'synced', flavour: 'nota-sync' });
    sync.status$.value = 'unlocked';
    sync.accountUnlockEnabled$.value = true;
    sync.user$.value = account;
    render(mobile ? <UserProfile initiallyOpen /> : <AccountSetting />);
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByText(/Notes and files sync automatically/)).toBeTruthy();
    expect(await screen.findByText('Nota Android')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
    expect(screen.getByText('Nota Desktop')).toBeTruthy();
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByText('Pause sync')).toBeTruthy();
    expect(screen.getByText('Keep a local copy')).toBeTruthy();
    expect(screen.getByText('Optional recovery methods')).toBeTruthy();
  }
);

test('mobile opens the signed-in profile and signs out of Nota independently', () => {
  sync.status$.value = 'unlocked';
  sync.user$.value = account;
  const view = render(<UserProfile />);
  fireEvent.click(screen.getByRole('button', { name: /alex@example.com/ }));
  const profile = within(screen.getByRole('dialog'));
  expect(profile.getByText(account.email)).toBeTruthy();
  expect(google.disconnect).not.toHaveBeenCalled();
  fireEvent.click(profile.getByRole('button', { name: 'Sign out' }));
  expect(sync.signOut).toHaveBeenCalledOnce();
  sync.user$.value = null;
  sync.status$.value = 'signed-out';
  view.rerender(<UserProfile />);
  expect(profile.getByLabelText('Email address')).toBeTruthy();
  expect(profile.getByText('Continue with Google')).toBeTruthy();
  expect(google.disconnect).not.toHaveBeenCalled();
});

test('mobile sign-in shows progress only while preparing the first synced copy', async () => {
  vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isMobileEdition: true });
  vi.stubGlobal('currentWorkspace', { id: 'original', flavour: 'local' });
  const copy = Promise.withResolvers<{ id: string; flavour: string }>();
  sync.signInWithGoogle.mockImplementationOnce(() => {
    sync.user$.value = account;
    sync.status$.value = 'unlocked';
  });
  transformLocalToCloud.mockReturnValueOnce(copy.promise);
  render(<SignInPanel onSkip={vi.fn()} />);
  fireEvent.click(screen.getByText('Continue with Google'));
  await screen.findByText('Syncing your notes…');
  expect(screen.queryByText('Cloud storage')).toBeNull();
  await act(async () => copy.resolve({ id: 'synced', flavour: 'nota-sync' }));
  expect(jumpToPage).toHaveBeenCalledExactlyOnceWith(
    'synced',
    'home',
    'replace'
  );
  expect(screen.queryByText('Syncing your notes…')).toBeNull();
});

test('an already unlocked dialog notifies once without copying a workspace', () => {
  vi.stubGlobal('currentWorkspace', { id: 'current', flavour: 'local' });
  sync.user$.value = account;
  sync.status$.value = 'unlocked';
  const onAuthenticated = vi.fn();
  const panel = () => (
    <SignInPanel onAuthenticated={onAuthenticated} onSkip={vi.fn()} />
  );
  const view = render(panel());
  view.rerender(panel());
  expect(onAuthenticated).toHaveBeenCalledExactlyOnceWith('authenticated');
  expect(transformLocalToCloud).not.toHaveBeenCalled();
  expect(jumpToPage).not.toHaveBeenCalled();
});

test('a global sign-in dialog syncs the active workspace before closing', async () => {
  const workspace = { id: 'current', flavour: 'local' };
  vi.stubGlobal('currentWorkspace', workspace);
  sync.signInWithGoogle.mockImplementationOnce(() => {
    sync.user$.value = account;
    sync.status$.value = 'unlocked';
  });
  transformLocalToCloud.mockResolvedValueOnce({
    id: 'synced',
    flavour: 'nota-sync',
  });
  const onAuthenticated = vi.fn();
  render(<SignInPanel onAuthenticated={onAuthenticated} onSkip={vi.fn()} />);
  fireEvent.click(screen.getByText('Continue with Google'));
  await waitFor(() =>
    expect(onAuthenticated).toHaveBeenCalledExactlyOnceWith('authenticated')
  );
  expect(transformLocalToCloud).toHaveBeenCalledExactlyOnceWith(
    workspace,
    null,
    'nota-sync',
    { firstForAccount: account.id }
  );
  expect(jumpToPage).toHaveBeenCalledBefore(onAuthenticated);
});

test('retries workspace activation after sign-in without asking for credentials again', async () => {
  vi.stubGlobal('currentWorkspace', { id: 'current', flavour: 'local' });
  sync.signInWithGoogle.mockImplementationOnce(() => {
    sync.user$.value = account;
    sync.status$.value = 'unlocked';
  });
  transformLocalToCloud
    .mockRejectedValueOnce(new Error('Copy interrupted'))
    .mockResolvedValueOnce({ id: 'synced', flavour: 'nota-sync' });
  const onAuthenticated = vi.fn();
  render(<SignInPanel onAuthenticated={onAuthenticated} onSkip={vi.fn()} />);
  fireEvent.click(screen.getByText('Continue with Google'));
  await screen.findByText('Copy interrupted');
  expect(onAuthenticated).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Retry sync'));
  await waitFor(() => expect(jumpToPage).toHaveBeenCalledOnce());
  expect(sync.signInWithGoogle).toHaveBeenCalledOnce();
  expect(onAuthenticated).toHaveBeenCalledOnce();
});

test.each([false, true])(
  'standalone sign-in respects redirect=%s',
  async redirect => {
    sync.signInWithGoogle.mockImplementationOnce(() => {
      sync.user$.value = account;
      sync.status$.value = 'unlocked';
      sync.remoteWorkspaces$.value = [{ id: 'remote' }];
    });
    const onAuthenticated = vi.fn();
    render(
      <SignInPanel
        standalone
        redirect={redirect}
        onAuthenticated={onAuthenticated}
        onSkip={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText('Continue with Google'));
    if (redirect) {
      await waitFor(() =>
        expect(onAuthenticated).toHaveBeenCalledExactlyOnceWith('authenticated')
      );
      expect(jumpToPage).not.toHaveBeenCalled();
    } else {
      await waitFor(() =>
        expect(jumpToPage).toHaveBeenCalledExactlyOnceWith(
          'remote',
          'home',
          'replace'
        )
      );
      expect(onAuthenticated).not.toHaveBeenCalled();
    }
    expect(transformLocalToCloud).not.toHaveBeenCalled();
  }
);

test('the main sign-in dialog waits for recovery key acknowledgement', () => {
  const onAuthenticated = vi.fn();
  const panel = () => (
    <SignInPanel onAuthenticated={onAuthenticated} onSkip={vi.fn()} />
  );
  sync.user$.value = account;
  sync.status$.value = 'unlocked';
  sync.pendingRecoveryKey$.value = 'NOTA-test';
  const view = render(panel());
  expect(screen.getByText('Save your recovery key')).toBeTruthy();
  expect(onAuthenticated).not.toHaveBeenCalled();
  sync.pendingRecoveryKey$.value = null;
  view.rerender(panel());
  expect(onAuthenticated).toHaveBeenCalledWith('authenticated');
});
