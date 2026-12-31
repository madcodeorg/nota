/* eslint-disable rxjs/finnish */
// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  FirstWorkspaceExistsError: class extends Error {},
  defaultBlobMode: 'nota-s3',
  pairing: false,
  driveConfigured: false,
  connectDrive: vi.fn(),
  driveUser: null as { sub: string; email: string } | null,
  workspace: { id: 'ws-local-1', flavour: 'local', engine: {} } as any,
  status: 'signed-out' as
    | 'signed-out'
    | 'connecting'
    | 'signed-in-needs-setup'
    | 'signed-in-locked'
    | 'unlocked',
  user: null as { id: string; email: string; canAddPassword?: boolean } | null,
  quota: null as {
    usedBytes: number;
    quotaBytes: number;
    maxBlobBytes: number;
    blobStorageEnabled: boolean;
  } | null,
  error: null as string | null,
  providers: {
    emailPassword: true,
    googleOAuth: true,
    appleOAuth: undefined as boolean | undefined,
    emailVerification: false,
    passwordReset: true,
    accountDeletion: true,
    accountUnlock: true,
  },
  recovery: null as string | null,
  confirmRecoveryKey: vi.fn(),
  requestPasswordReset: vi.fn(),
  requestFirstPasswordCode: vi.fn(),
  resetPassword: vi.fn(),
  requestDeletionCode: vi.fn(),
  deleteAccount: vi.fn(),
  loginWithEmail: vi.fn(),
  registerWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithApple: vi.fn(),
  pendingAppleSignIn: null as { cancel: () => void } | null,
  retryAccountSync: vi.fn(),
  accountUnlock: true,
  canEnableAccountUnlock: false,
  enableAccountUnlock: vi.fn(),
  remote: [] as { id: string }[],
  getWorkspaceKey: vi.fn(),
  unlockWithPassphrase: vi.fn(),
  unlockWithRecoveryKey: vi.fn(),
  changePassphrase: vi.fn(),
  regenerateRecoveryKey: vi.fn(),
  refreshRemoteWorkspaces: vi.fn(),
  lock: vi.fn(),
  signOut: vi.fn(),
  refreshQuota: vi.fn().mockResolvedValue(null),
  listSignedInDevices: vi.fn().mockResolvedValue([]),
  transformLocalToCloud: vi.fn(),
  transformNotaSyncToLocal: vi.fn(),
  jumpToPage: vi.fn(),
}));

vi.mock('@nota/core/modules/google-auth', () => ({
  GoogleAuthService: class GoogleAuthService {},
}));
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('@nota/core/modules/nota-sync', () => ({
  NotaSyncService: class NotaSyncService {},
}));
vi.mock('@nota/core/modules/nota-sync/services/nota-sync', () => ({
  FirstWorkspaceExistsError: mocks.FirstWorkspaceExistsError,
}));
vi.mock('@nota/core/modules/workspace/services/transform', () => ({
  WorkspaceTransformService: class WorkspaceTransformService {},
}));
vi.mock('@nota/core/modules/workspace-engine/impls/nota-sync', () => ({
  NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL: 'nota-sync-workspace-changed',
  getDefaultNotaSyncBlobMode: () => mocks.defaultBlobMode,
  registerNotaSyncWorkspaces: (_userId: string, remote: { id: string }[]) =>
    remote.filter(ws => ws.id !== 'hidden'),
  setDefaultNotaSyncBlobMode: vi.fn(),
  getNotaSyncWorkspaceBlobMode: () => 'nota-s3',
  getNotaSyncWorkspaceOwner: () => mocks.user?.id,
  isNotaSyncWorkspacePaused: (id: string) => id === 'paused',
  setNotaSyncWorkspacePaused: vi.fn(),
}));
vi.mock('@nota/core/components/hooks/use-navigate-helper', () => ({
  RouteLogic: { REPLACE: 'replace' },
  useNavigateHelper: () => ({ jumpToPage: mocks.jumpToPage }),
}));
vi.mock('@nota/infra', () => ({
  LiveData: { from: (state: unknown) => state },
  useServiceOptional: () => ({ workspace: mocks.workspace }),
  useLiveData: (ld?: { key: string } | null) => {
    switch (ld?.key) {
      case 'pairing':
        return mocks.pairing;
      case 'workspaces':
        return mocks.remote;
      case 'accountUnlock':
        return mocks.accountUnlock;
      case 'canEnableAccountUnlock':
        return mocks.canEnableAccountUnlock;
      case 'drive':
        return mocks.driveUser;
      case 'providers':
        return mocks.providers;
      case 'pendingAppleSignIn':
        return mocks.pendingAppleSignIn;
      case 'recovery':
        return mocks.recovery;
      case 'status':
        return mocks.status;
      case 'user':
        return mocks.user;
      case 'quota':
        return mocks.quota;
      case 'files':
        return mocks.workspace.engine.client.blobFrontend.state$;
      case 'error':
        return mocks.error;
      default:
        return null;
    }
  },
  useService: (service: { name: string }) => {
    if (service.name === 'GoogleAuthService') {
      return {
        configured: mocks.driveConfigured,
        connect: mocks.connectDrive,
        session: {
          userInfo$: {
            key: 'drive',
            get value() {
              return mocks.driveUser;
            },
          },
        },
      };
    }
    if (service.name === 'WorkspaceService') {
      return { workspace: mocks.workspace };
    }
    if (service.name === 'WorkspaceTransformService') {
      return {
        transformLocalToCloud: mocks.transformLocalToCloud,
        transformNotaSyncToLocal: mocks.transformNotaSyncToLocal,
      };
    }
    return {
      pauseApprovalChecks: vi.fn(),
      pairingAvailable$: { key: 'pairing' },
      startPairing: async () => ({
        qrText: 'pair',
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      }),
      cancelPairing: vi.fn(),
      remoteWorkspaces$: {
        key: 'workspaces',
        get value() {
          return mocks.remote;
        },
      },
      status$: {
        key: 'status',
        get value() {
          return mocks.status;
        },
      },
      user$: {
        key: 'user',
        get value() {
          return mocks.user;
        },
      },
      accountUnlockEnabled$: { key: 'accountUnlock' },
      canEnableAccountUnlock$: { key: 'canEnableAccountUnlock' },
      quota$: { key: 'quota' },
      error$: { key: 'error', next: vi.fn() },
      pendingRecoveryKey$: { key: 'recovery' },
      providers$: { key: 'providers' },
      pendingDesktopAppleSignIn$: { key: 'pendingAppleSignIn' },
      confirmRecoveryKey: mocks.confirmRecoveryKey,
      requestPasswordReset: mocks.requestPasswordReset,
      requestFirstPasswordCode: mocks.requestFirstPasswordCode,
      resetPassword: mocks.resetPassword,
      requestDeletionCode: mocks.requestDeletionCode,
      deleteAccount: mocks.deleteAccount,
      loginWithEmail: mocks.loginWithEmail,
      registerWithEmail: mocks.registerWithEmail,
      signInWithGoogle: mocks.signInWithGoogle,
      signInWithApple: mocks.signInWithApple,
      retryAccountSync: mocks.retryAccountSync,
      enableAccountUnlock: mocks.enableAccountUnlock,
      getWorkspaceKey: mocks.getWorkspaceKey,
      unlockWithPassphrase: mocks.unlockWithPassphrase,
      unlockWithRecoveryKey: mocks.unlockWithRecoveryKey,
      changePassphrase: mocks.changePassphrase,
      regenerateRecoveryKey: mocks.regenerateRecoveryKey,
      refreshRemoteWorkspaces: mocks.refreshRemoteWorkspaces,
      lock: mocks.lock,
      signOut: mocks.signOut,
      refreshQuota: mocks.refreshQuota,
      listSignedInDevices: mocks.listSignedInDevices,
    };
  },
}));
vi.mock('@nota/component/setting-components', () => ({
  SettingRow: ({
    name,
    desc,
    children,
  }: {
    name: string;
    desc: string;
    children: ReactNode;
  }) => (
    <section>
      <h3>{name}</h3>
      <p>{desc}</p>
      {children}
    </section>
  ),
}));
vi.mock('@nota/component/ui/button', () => ({
  Button: ({
    variant: _variant,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) => (
    <button {...props} />
  ),
}));

import { NotaSyncStoragePanel } from './nota-sync';

beforeEach(() => {
  localStorage.clear();
  mocks.workspace = { id: 'ws-local-1', flavour: 'local', engine: {} };
  mocks.driveConfigured = false;
  mocks.defaultBlobMode = 'nota-s3';
  mocks.pairing = false;
  mocks.driveUser = null;
  mocks.status = 'signed-out';
  mocks.accountUnlock = true;
  mocks.canEnableAccountUnlock = false;
  mocks.remote = [];
  mocks.getWorkspaceKey.mockReturnValue(new Uint8Array(32));
  mocks.refreshRemoteWorkspaces.mockImplementation(async () => mocks.remote);
  mocks.transformLocalToCloud.mockResolvedValue({
    id: 'synced',
    flavour: 'nota-sync',
  });
  mocks.recovery = null;
  mocks.providers.emailVerification = false;
  mocks.providers.googleOAuth = true;
  mocks.providers.appleOAuth = undefined;
  mocks.pendingAppleSignIn = null;
  mocks.providers.emailPassword = true;
  mocks.user = null;
  mocks.quota = null;
  mocks.error = null;
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('NotaSyncStoragePanel', () => {
  function unlock() {
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.status = 'unlocked';
  }

  test('Google sign-in connects onboarding once before navigating and keeps Drive separate', async () => {
    mocks.signInWithGoogle.mockImplementationOnce(unlock);
    const onConnected = vi.fn();
    render(<NotaSyncStoragePanel onConnected={onConnected} />);
    expect(screen.getByText(/copy of this workspace/)).toBeTruthy();
    expect(screen.getByText(/Nota Cloud can decrypt and recover/)).toBeTruthy();
    fireEvent.click(screen.getByText('Continue with Google'));
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledWith('synced', 'home', 'replace')
    );
    expect(mocks.transformLocalToCloud).toHaveBeenCalledExactlyOnceWith(
      mocks.workspace,
      null,
      'nota-sync',
      { firstForAccount: 'u1' }
    );
    expect(onConnected).toHaveBeenCalledWith({
      id: 'synced',
      flavour: 'nota-sync',
    });
    expect(onConnected).toHaveBeenCalledBefore(mocks.jumpToPage);
    expect(mocks.connectDrive).not.toHaveBeenCalled();
    expect(screen.queryByText('I saved it')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lock' })).toBeNull();
    expect(screen.getByText('Sign out')).toBeTruthy();
  });

  test.each(['isIOS', 'isElectron'] as const)(
    'Apple opens synced notes on %s with policy and Hide My Email guidance',
    async platform => {
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isIOS: platform === 'isIOS',
        isElectron: platform === 'isElectron',
        isWeb: false,
      });
      mocks.providers.appleOAuth = true;
      mocks.signInWithApple.mockImplementationOnce(unlock);
      render(<NotaSyncStoragePanel embedded />);
      expect(
        screen.getByRole('button', { name: 'Continue with Google' })
      ).toBeTruthy();
      expect(screen.getByLabelText('Email address')).toBeTruthy();
      const apple = screen.getByRole('button', {
        name: 'Sign in with Apple',
        description:
          /accept the Privacy Policy.*Hide My Email can create a separate Nota account/,
      });
      expect(
        screen
          .getByRole('link', { name: 'Privacy Policy' })
          .getAttribute('href')
      ).toBe('https://thenota.app/privacy.html');
      fireEvent.click(apple);
      await waitFor(() => expect(mocks.jumpToPage).toHaveBeenCalledOnce());
      expect(mocks.signInWithApple).toHaveBeenCalledExactlyOnceWith(true);
      expect(mocks.signInWithGoogle).not.toHaveBeenCalled();
      expect(mocks.connectDrive).not.toHaveBeenCalled();
    }
  );

  test('Apple stays hidden for older or disabled servers, the web, and Android', () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isElectron: true,
      isIOS: false,
    });
    const panel = render(<NotaSyncStoragePanel embedded />);
    const apple = () =>
      screen.queryByRole('button', { name: 'Sign in with Apple' });
    expect(apple()).toBeNull();
    mocks.providers.appleOAuth = false;
    panel.rerender(<NotaSyncStoragePanel embedded />);
    expect(apple()).toBeNull();
    mocks.providers.appleOAuth = true;
    for (const isAndroid of [false, true]) {
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isElectron: false,
        isAndroid,
        isWeb: !isAndroid,
      });
      panel.rerender(<NotaSyncStoragePanel embedded />);
      expect(apple()).toBeNull();
      expect(screen.queryByText(/Hide My Email/)).toBeNull();
    }
  });

  test('desktop users can cancel a browser wait and use all sign-in methods again', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isElectron: true,
      isIOS: false,
    });
    mocks.providers.appleOAuth = true;
    const login = Promise.withResolvers<'cancelled'>();
    const cancel = vi.fn(() => {
      mocks.pendingAppleSignIn = null;
      mocks.status = 'signed-out';
      login.resolve('cancelled');
    });
    mocks.signInWithApple.mockImplementationOnce(() => {
      mocks.pendingAppleSignIn = { cancel };
      mocks.status = 'connecting';
      return login.promise;
    });
    render(<NotaSyncStoragePanel embedded />);
    const apple = screen.getByRole('button', { name: 'Sign in with Apple' });
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const email = screen.getByLabelText('Email address');
    fireEvent.click(apple);
    expect(apple.hasAttribute('disabled')).toBe(true);
    fireEvent.click(
      screen.getByRole('button', { name: 'Cancel Apple sign-in' })
    );
    await waitFor(() => expect(apple.hasAttribute('disabled')).toBe(false));
    expect(cancel).toHaveBeenCalledOnce();
    expect(google.hasAttribute('disabled')).toBe(false);
    expect(email.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText('Cancel Apple sign-in')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
  });

  test('cancelling Apple keeps the account form ready for another attempt', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isIOS: true,
      isElectron: false,
    });
    mocks.providers.appleOAuth = true;
    mocks.providers.googleOAuth = false;
    mocks.signInWithApple.mockResolvedValueOnce('cancelled');
    render(<NotaSyncStoragePanel embedded />);
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    const apple = screen.getByRole('button', { name: 'Sign in with Apple' });
    expect(screen.getByText('or')).toBeTruthy();
    fireEvent.click(apple);
    await waitFor(() => expect(apple.hasAttribute('disabled')).toBe(false));
    expect(mocks.signInWithApple).toHaveBeenCalledExactlyOnceWith(true);
    expect(
      screen.getByRole('heading', { name: 'Create account' })
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.registerWithEmail).not.toHaveBeenCalled();
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
  });

  test('a concurrent first sync opens the winner without retrying the copy', async () => {
    mocks.signInWithGoogle.mockImplementationOnce(unlock);
    mocks.transformLocalToCloud.mockImplementationOnce(async () => {
      mocks.remote = [{ id: 'winner' }];
      throw new mocks.FirstWorkspaceExistsError();
    });
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Continue with Google'));
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledExactlyOnceWith(
        'winner',
        'home',
        'replace'
      )
    );
    expect(mocks.transformLocalToCloud).toHaveBeenCalledExactlyOnceWith(
      mocks.workspace,
      null,
      'nota-sync',
      { firstForAccount: 'u1' }
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('email sign-in prefers the last accessible synced workspace', async () => {
    mocks.loginWithEmail.mockImplementationOnce(unlock);
    mocks.remote = [{ id: 'first' }, { id: 'last' }];
    localStorage.setItem('last_workspace_id', 'last');
    render(<NotaSyncStoragePanel />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'account-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledExactlyOnceWith(
        'last',
        'home',
        'replace'
      )
    );
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('hidden, paused and locked workspaces never trigger a new copy or navigation', async () => {
    mocks.signInWithGoogle.mockImplementationOnce(unlock);
    mocks.remote = [{ id: 'hidden' }, { id: 'paused' }, { id: 'locked' }];
    mocks.getWorkspaceKey.mockImplementation(id =>
      id === 'locked' ? null : new Uint8Array(32)
    );
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Continue with Google'));
    await screen.findByText(/Your synced notes are unavailable/);
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('a saved Drive preference requires explicit attachment confirmation', async () => {
    mocks.defaultBlobMode = 'google-drive';
    mocks.driveConfigured = true;
    mocks.signInWithGoogle.mockImplementationOnce(unlock);
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Continue with Google'));
    await screen.findByText(/Confirm your Google Drive attachment account/);
    expect(mocks.connectDrive).not.toHaveBeenCalled();
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
    expect(screen.getByText('Sync this workspace')).toBeTruthy();
  });

  test('opens the paired workspace when the QR request is approved', async () => {
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.status = 'signed-in-locked';
    mocks.remote = [{ id: 'paired' }];
    mocks.pairing = true;
    const view = render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Recovery options'));
    fireEvent.click(screen.getByText('Show pairing QR code'));
    await screen.findByText(/Waiting for approval/);
    unlock();
    view.rerender(<NotaSyncStoragePanel />);
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledExactlyOnceWith(
        'paired',
        'home',
        'replace'
      )
    );
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('account unlock outages keep password, recovery and pairing available', async () => {
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.status = 'signed-in-locked';
    mocks.remote = [{ id: 'remote' }];
    mocks.pairing = true;
    mocks.unlockWithPassphrase.mockImplementationOnce(unlock);
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Recovery options'));
    expect(screen.getByText('Show pairing QR code')).toBeTruthy();
    expect(screen.getByText('Use recovery key instead')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Sync passphrase'), {
      target: { value: 'original-password' },
    });
    fireEvent.click(screen.getByText('Unlock sync'));
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledExactlyOnceWith(
        'remote',
        'home',
        'replace'
      )
    );
    expect(mocks.unlockWithPassphrase).toHaveBeenCalledExactlyOnceWith(
      'original-password'
    );
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('recovering an empty account leaves local notes on this device', async () => {
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.status = 'signed-in-locked';
    mocks.unlockWithPassphrase.mockImplementationOnce(unlock);
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Recovery options'));
    fireEvent.change(screen.getByLabelText('Sync passphrase'), {
      target: { value: 'original-password' },
    });
    fireEvent.click(screen.getByText('Unlock sync'));
    await screen.findByText('Sync this workspace');
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
  });

  test.each([
    ['signed-in-needs-setup', [], 'synced'],
    ['signed-in-locked', [{ id: 'existing' }], 'existing'],
    ['signed-in-locked', [], null],
  ] as const)(
    'retries account-managed sync from %s with workspaces %j',
    async (status, remote, target) => {
      mocks.user = { id: 'u1', email: 'alice@example.com' };
      mocks.status = status;
      mocks.remote = [...remote];
      mocks.retryAccountSync.mockImplementationOnce(unlock);
      render(<NotaSyncStoragePanel />);
      expect(screen.queryByText('Create recovery key')).toBeNull();
      expect(screen.queryByLabelText('Sync passphrase')).toBeNull();
      expect(screen.getByText('Sign out')).toBeTruthy();
      fireEvent.click(screen.getByText('Retry sync'));
      await screen.findByText('Advanced');
      expect(mocks.retryAccountSync).toHaveBeenCalledOnce();
      expect(mocks.transformLocalToCloud).toHaveBeenCalledTimes(
        status === 'signed-in-needs-setup' ? 1 : 0
      );
      if (target) {
        expect(mocks.jumpToPage).toHaveBeenCalledExactlyOnceWith(
          target,
          'home',
          'replace'
        );
      } else {
        expect(mocks.jumpToPage).not.toHaveBeenCalled();
      }
    }
  );

  test('keeps private vault unlock and requires explicit consent to enable account unlock', async () => {
    mocks.accountUnlock = false;
    mocks.status = 'signed-in-locked';
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.remote = [{ id: 'remote' }];
    mocks.unlockWithRecoveryKey.mockImplementationOnce(() => {
      unlock();
      mocks.canEnableAccountUnlock = true;
    });
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByText('Unlock sync')).toBeNull();
    expect(screen.queryByLabelText('Sync passphrase')).toBeNull();
    expect(screen.queryByText('Add this device')).toBeNull();
    expect(screen.getByText('Unlock your notes')).toBeTruthy();
    expect(screen.getByText(/Profile → Add a device/)).toBeTruthy();
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Recovery options'));
    fireEvent.click(screen.getByText('Use recovery key instead'));
    fireEvent.change(screen.getByLabelText('Recovery key'), {
      target: { value: 'NOTA-test' },
    });
    fireEvent.click(screen.getByText('Unlock sync'));
    await waitFor(() =>
      expect(mocks.jumpToPage).toHaveBeenCalledWith('remote', 'home', 'replace')
    );
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
    expect(screen.queryByText('Lock')).toBeNull();
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByText('Lock')).toBeTruthy();
    expect(screen.getByText(/allows Nota Cloud to decrypt/)).toBeTruthy();
    expect(mocks.enableAccountUnlock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Add a device'));
    await screen.findByText(/Approved. Open Nota/);
    expect(mocks.enableAccountUnlock).toHaveBeenCalledOnce();
  });

  test('leaves manual Sync this workspace available after a failed automatic copy', async () => {
    mocks.signInWithGoogle.mockImplementationOnce(unlock);
    mocks.transformLocalToCloud.mockRejectedValueOnce(
      new Error('Page could not be copied')
    );
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Continue with Google'));
    await screen.findByText('Page could not be copied');
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sync this workspace'));
    await waitFor(() => expect(mocks.jumpToPage).toHaveBeenCalledOnce());
    expect(mocks.transformLocalToCloud).toHaveBeenCalledTimes(2);
  });
  test('offers email without a Google button or separator when OAuth is disabled', () => {
    mocks.providers.googleOAuth = false;
    render(<NotaSyncStoragePanel embedded />);
    expect(
      screen.getByRole('heading', { name: 'Sign in to Nota' })
    ).toBeTruthy();
    expect(screen.queryByText('Continue with Google')).toBeNull();
    expect(screen.queryByText('or')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Privacy Policy' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByText(/Plus|upgrade|pricing/i)).toBeNull();
  });

  test('reveals a password on demand and hides it again when switching forms', () => {
    render(<NotaSyncStoragePanel embedded />);
    const input = () => screen.getByLabelText('Password') as HTMLInputElement;
    expect(input().type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input().type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(input().type).toBe('password');
    expect(
      screen.getByRole('heading', { name: 'Create account' })
    ).toBeTruthy();
  });

  test('requires the checkbox only inside the email signup form', async () => {
    mocks.registerWithEmail.mockImplementation(async () => {
      unlock();
      return { verificationRequired: false };
    });

    render(<NotaSyncStoragePanel />);

    // No technical Server URL input exposed to everyday users.
    expect(screen.queryByLabelText('Sync server URL')).toBeNull();

    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'account-password-42' },
    });
    const submit = screen.getByRole('button', { name: 'Create account' });
    const form = submit.closest('form')!;
    const consent = within(form).getByRole('checkbox', {
      name: /I accept the Privacy Policy/,
    }) as HTMLInputElement;
    expect(consent.checked).toBe(false);
    const policy = within(form).getByRole('link', { name: 'Privacy Policy' });
    expect(policy.getAttribute('href')).toBe(
      'https://thenota.app/privacy.html'
    );
    expect(policy.getAttribute('target')).toBe('_blank');
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.submit(form);
    expect(mocks.registerWithEmail).not.toHaveBeenCalled();
    fireEvent.click(consent);
    fireEvent.click(submit);

    await waitFor(() => {
      expect(mocks.registerWithEmail).toHaveBeenCalledWith({
        email: 'alice@example.com',
        password: 'account-password-42',
        privacyPolicyAccepted: true,
      });
      expect(mocks.jumpToPage).toHaveBeenCalledOnce();
      expect(screen.queryByTestId('nota-sync-recovery-key')).toBeNull();
    });
  });

  test.each(['login', 'register'])(
    'Google accepts the linked policy on the first click from %s',
    async mode => {
      mocks.signInWithGoogle.mockImplementationOnce(unlock);
      render(<NotaSyncStoragePanel embedded />);
      if (mode === 'register') {
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
        expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(
          false
        );
      }
      const google = screen.getByRole('button', {
        name: 'Continue with Google',
        description: /accept the Privacy Policy/,
      });
      const notice = document.getElementById(
        google.getAttribute('aria-describedby')!
      );
      expect(notice?.querySelector('a')?.href).toBe(
        'https://thenota.app/privacy.html'
      );
      expect(google.hasAttribute('disabled')).toBe(false);
      fireEvent.click(google);
      await waitFor(() => expect(mocks.jumpToPage).toHaveBeenCalledOnce());
      expect(mocks.signInWithGoogle).toHaveBeenCalledExactlyOnceWith(true);
      expect(mocks.registerWithEmail).not.toHaveBeenCalled();
    }
  );

  test('a rejected Google consent stays on sign-in without opening email signup', async () => {
    mocks.signInWithGoogle.mockResolvedValueOnce('privacy-policy-required');
    render(<NotaSyncStoragePanel embedded />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue with Google' })
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Google sign-in'
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(mocks.jumpToPage).not.toHaveBeenCalled();
  });

  test('leaving signup clears acceptance', () => {
    render(<NotaSyncStoragePanel />);
    const signup = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    signup();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    signup();
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(
      false
    );
  });

  test('submits the email form once without creating an account', async () => {
    mocks.loginWithEmail.mockResolvedValue(undefined);
    render(<NotaSyncStoragePanel embedded />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'account-password-42' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(mocks.loginWithEmail).toHaveBeenCalledTimes(1);
      expect(mocks.registerWithEmail).not.toHaveBeenCalled();
      expect(
        (screen.getByLabelText('Password') as HTMLInputElement).value
      ).toBe('');
    });
  });

  test('clears stale sign-in feedback when the profile signs in from another panel', async () => {
    mocks.loginWithEmail.mockRejectedValueOnce(new Error('Invalid password'));
    const view = render(<NotaSyncStoragePanel />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'incorrect-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Invalid password');

    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.status = 'unlocked';
    view.rerender(<NotaSyncStoragePanel />);
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();

    mocks.user = null;
    mocks.status = 'signed-out';
    view.rerender(<NotaSyncStoragePanel />);
    expect(
      (screen.getByLabelText('Email address') as HTMLInputElement).value
    ).toBe('');
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe(
      ''
    );
  });

  test('keeps a manually rotated recovery key visible until confirmed', async () => {
    mocks.status = 'unlocked';
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.recovery = 'NOTA-ABCD-EFGH-JKLM-NPQR';
    mocks.confirmRecoveryKey.mockImplementation(async () => {
      mocks.status = 'unlocked';
      mocks.recovery = null;
    });
    const view = render(<NotaSyncStoragePanel />);
    expect(screen.queryByLabelText('New sync passphrase')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Sync this workspace' })
    ).toBeNull();
    view.unmount();
    render(<NotaSyncStoragePanel />);
    expect(screen.getByTestId('nota-sync-recovery-key').textContent).toBe(
      mocks.recovery
    );
    fireEvent.click(screen.getByRole('button', { name: 'I saved it' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Sync this workspace' })
      ).toBeTruthy()
    );
    expect(mocks.confirmRecoveryKey).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('nota-sync-recovery-key')).toBeNull();
  });

  test.each([
    ['012-345', '012345'],
    ['0123 4567', '01234567'],
  ])(
    'verifies the grouped signup code %s and starts sync immediately',
    async (pasted, expected) => {
      mocks.providers.emailVerification = true;
      mocks.registerWithEmail.mockResolvedValueOnce({
        verificationRequired: true,
      });
      render(<NotaSyncStoragePanel />);
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'alice@example.com' },
      });
      fireEvent.change(screen.getByLabelText('Password'), {
        target: { value: 'account-password' },
      });
      fireEvent.click(screen.getByRole('checkbox'));
      fireEvent.click(
        screen.getByRole('button', { name: 'Send verification code' })
      );
      const input = await screen.findByLabelText('Email verification code');
      const submit = screen.getByRole('button', {
        name: 'Verify and create account',
      });
      expect(input.getAttribute('autocomplete')).toBe('one-time-code');
      expect(input.getAttribute('inputmode')).toBe('numeric');
      for (const value of ['01234', '0123456', '012345678', '0123x456']) {
        fireEvent.change(input, { target: { value } });
        expect(submit.hasAttribute('disabled')).toBe(true);
      }
      fireEvent.change(input, { target: { value: pasted } });
      expect(submit.hasAttribute('disabled')).toBe(false);
      expect(mocks.registerWithEmail).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText('Password')).toBeNull();
      mocks.registerWithEmail.mockImplementationOnce(async () => {
        unlock();
        return { verificationRequired: false };
      });
      fireEvent.click(submit);
      await waitFor(() => expect(mocks.jumpToPage).toHaveBeenCalledOnce());
      expect(mocks.registerWithEmail).toHaveBeenLastCalledWith({
        email: 'alice@example.com',
        password: 'account-password',
        privacyPolicyAccepted: true,
        verificationCode: expected,
      });
      expect(screen.queryByTestId('nota-sync-recovery-key')).toBeNull();
    }
  );

  test('explains password reset and returns to login without changing encryption', async () => {
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByText(/Older private vaults may need/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    const input = await screen.findByLabelText('Email verification code');
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'new-password' },
    });
    const submit = screen.getByRole('button', { name: 'Set new password' });
    fireEvent.change(input, { target: { value: '012345' } });
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.submit(submit.closest('form') as HTMLFormElement);
    expect(mocks.resetPassword).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '0123-4567' } });
    fireEvent.click(submit);
    await screen.findByRole('button', { name: 'Sign in' });
    expect(mocks.requestPasswordReset).toHaveBeenCalledWith(
      'alice@example.com'
    );
    expect(mocks.resetPassword).toHaveBeenCalledWith(
      'alice@example.com',
      '01234567',
      'new-password'
    );
    expect(mocks.changePassphrase).not.toHaveBeenCalled();
    expect(mocks.loginWithEmail).not.toHaveBeenCalled();
  });

  test('requires deletion warning, email code, and a separate confirmation even if locked', async () => {
    mocks.status = 'signed-in-locked';
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByText('Delete account')).toBeNull();
    fireEvent.click(screen.getByText('Recovery options'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByText(/Local notes and files/)).toBeTruthy();
    expect(mocks.requestDeletionCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send deletion code' }));
    const input = await screen.findByLabelText('Email verification code');
    const confirm = screen.getByRole('button', {
      name: 'Permanently delete account',
    });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    fireEvent.change(input, { target: { value: '012345' } });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    fireEvent.change(input, { target: { value: '0123 4567' } });
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mocks.deleteAccount).toHaveBeenCalledWith('01234567')
    );
  });

  test('a signed-in Google user can add email sign-in to the same account', async () => {
    unlock();
    mocks.user!.canAddPassword = true;
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Advanced'));
    fireEvent.click(screen.getByText('Add email sign-in'));
    const code = await screen.findByLabelText('Email verification code');
    expect(mocks.requestFirstPasswordCode).toHaveBeenCalledOnce();
    expect(mocks.signOut).not.toHaveBeenCalled();
    fireEvent.change(code, { target: { value: '00123456' } });
    fireEvent.change(screen.getByLabelText('New email password'), {
      target: { value: 'test-password' },
    });
    fireEvent.click(screen.getByText('Set password'));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledOnce());
    expect(mocks.resetPassword).toHaveBeenCalledWith(
      'alice@example.com',
      '00123456',
      'test-password'
    );
  });

  test('a synced workspace shows status with maintenance controls tucked away', () => {
    unlock();
    mocks.workspace = { id: 'existing', flavour: 'nota-sync', engine: {} };
    mocks.remote = [{ id: 'existing' }];
    render(<NotaSyncStoragePanel />);
    expect(
      screen.getByText(/Notes and files sync automatically across devices/)
    ).toBeTruthy();
    expect(screen.queryByText('Check devices')).toBeNull();
    expect(screen.queryByText('Pause sync')).toBeNull();
    expect(screen.queryByText('Keep a local copy')).toBeNull();
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.queryByText('Add email sign-in')).toBeNull();
    expect(screen.getByText('Pause sync')).toBeTruthy();
    expect(screen.getByText('Keep a local copy')).toBeTruthy();
  });

  test.each([
    [{ pendingUpload: 1 }, /waiting to upload/],
    [{ uploading: 1 }, /Syncing files/],
    [{ error: 1, pendingUpload: 1 }, /couldn’t sync/],
    [{ overSize: 1, error: 1 }, /too large to sync/],
    [{ overCapacity: true, error: 1 }, /retry automatically/],
  ] as const)(
    'shows the current attachment state in the shared sync controls (%j)',
    (status, message) => {
      unlock();
      const state$ = { key: 'files', ...status };
      mocks.workspace = {
        id: 'existing',
        flavour: 'nota-sync',
        engine: { client: { blobFrontend: { state$ } } },
      };
      mocks.remote = [{ id: 'existing' }];
      render(<NotaSyncStoragePanel />);
      expect(screen.getByText(message)).toBeTruthy();
      expect(
        screen.queryByText(/Notes and files sync automatically/)
      ).toBeNull();
    }
  );

  test('keeps routine mobile upload progress and past download errors out of settings', () => {
    unlock();
    vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isMobileEdition: true });
    try {
      const state$ = { key: 'files', error: 1, uploading: 1 };
      mocks.workspace = {
        id: 'existing',
        flavour: 'nota-sync',
        engine: { client: { blobFrontend: { state$ } } },
      };
      mocks.remote = [{ id: 'existing' }];
      render(<NotaSyncStoragePanel />);
      expect(
        screen.getByText(/Notes and files sync automatically/)
      ).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('an unlocked older device can approve and copy in one action', async () => {
    unlock();
    mocks.canEnableAccountUnlock = true;
    mocks.accountUnlock = false;
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByText('Sync this workspace')).toBeNull();
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sync and add a device'));
    await waitFor(() => expect(mocks.jumpToPage).toHaveBeenCalledOnce());
    expect(mocks.enableAccountUnlock).toHaveBeenCalledBefore(
      mocks.transformLocalToCloud
    );
  });

  test('keeps Cloud available when Drive has no client', () => {
    mocks.status = 'unlocked';
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByLabelText('Attachment storage')).toBeNull();
    fireEvent.click(screen.getByText('Advanced'));
    expect(
      (
        screen.getByRole('option', {
          name: /Google Drive/,
        }) as HTMLOptionElement
      ).disabled
    ).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Sync this workspace',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false);
  });

  test('shows which Drive account will store attachments without changing the Nota identity', () => {
    mocks.status = 'unlocked';
    mocks.user = { id: 'u1', email: 'alex@example.com' };
    mocks.driveUser = { sub: 'google-id', email: 'files@example.org' };
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByLabelText('Attachment storage')).toBeNull();
    fireEvent.click(screen.getByText('Advanced'));
    fireEvent.change(screen.getByLabelText('Attachment storage'), {
      target: { value: 'google-drive' },
    });
    expect(screen.getByText('alex@example.com')).toBeTruthy();
    expect(screen.getByText(/Google Drive for files@example.org/)).toBeTruthy();
    expect(mocks.connectDrive).not.toHaveBeenCalled();
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('requires a Drive account before creating a workspace with Drive attachments', async () => {
    mocks.status = 'unlocked';
    mocks.driveConfigured = true;
    mocks.connectDrive.mockResolvedValue(undefined);
    render(<NotaSyncStoragePanel />);
    expect(screen.queryByLabelText('Attachment storage')).toBeNull();
    fireEvent.click(screen.getByText('Advanced'));
    fireEvent.change(screen.getByLabelText('Attachment storage'), {
      target: { value: 'google-drive' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Sync this workspace' })
    );
    await screen.findByText('Connect Google Drive before syncing attachments.');
    expect(mocks.connectDrive).toHaveBeenCalledOnce();
    expect(mocks.transformLocalToCloud).not.toHaveBeenCalled();
  });

  test('keeps QR pairing visible and opens one recovery method at a time', async () => {
    unlock();
    mocks.pairing = true;
    render(<NotaSyncStoragePanel />);
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByText('Scan a QR code')).toBeTruthy();
    expect(screen.getByText('Optional recovery methods')).toBeTruthy();
    expect(screen.queryByLabelText('New sync passphrase')).toBeNull();
    expect(screen.queryByText('Generate new recovery key')).toBeNull();
    const passphrase = screen.getByRole('button', { name: 'Sync passphrase' });
    fireEvent.click(passphrase);
    fireEvent.change(screen.getByLabelText('New sync passphrase'), {
      target: { value: 'discard-me' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Recovery key' }));
    expect(screen.queryByLabelText('New sync passphrase')).toBeNull();
    expect(screen.getByText(/replaces your previous key/)).toBeTruthy();
    expect(mocks.regenerateRecoveryKey).not.toHaveBeenCalled();
    fireEvent.click(passphrase);
    expect(
      (screen.getByLabelText('New sync passphrase') as HTMLInputElement).value
    ).toBe('');
    for (const label of ['New sync passphrase', 'Confirm sync passphrase']) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: 'test-phrase' },
      });
    }
    fireEvent.click(screen.getByText('Save passphrase'));
    await screen.findByText('Sync passphrase updated.');
    expect(mocks.changePassphrase).toHaveBeenCalledExactlyOnceWith(
      'test-phrase'
    );
    expect(screen.queryByLabelText('New sync passphrase')).toBeNull();
    fireEvent.click(screen.getByText('Recovery key'));
    fireEvent.click(screen.getByText('Generate new recovery key'));
    await waitFor(() =>
      expect(mocks.regenerateRecoveryKey).toHaveBeenCalledOnce()
    );
  });

  test('shows storage and sync controls without advertising a paid plan', async () => {
    mocks.status = 'unlocked';
    mocks.user = { id: 'u1', email: 'alice@example.com' };
    mocks.quota = {
      usedBytes: 5 * 1024 * 1024,
      quotaBytes: 1024 * 1024 * 1024,
      maxBlobBytes: 10 * 1024 * 1024,
      blobStorageEnabled: true,
    };
    mocks.transformLocalToCloud.mockResolvedValue({
      id: 'ws-e2ee-1',
      flavour: 'nota-sync',
    });

    render(<NotaSyncStoragePanel />);

    expect(screen.getByText(/5\.0 MB of 1\.00 GB used/)).toBeTruthy();
    expect(screen.getByText('Signed-in devices')).toBeTruthy();
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.queryByText(/Plus|pricing|subscription/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull();
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('0');

    expect(screen.queryByLabelText('New sync passphrase')).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Sync this workspace' })
    );
    await waitFor(() => {
      expect(mocks.transformLocalToCloud).toHaveBeenCalledWith(
        mocks.workspace,
        null,
        'nota-sync',
        { firstForAccount: 'u1' }
      );
      expect(mocks.jumpToPage).toHaveBeenCalledWith(
        'ws-e2ee-1',
        'home',
        'replace'
      );
    });
  });
});
