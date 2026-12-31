/**
 * @vitest-environment happy-dom
 */

import { Framework } from '@nota/infra';
import {
  generateMasterKey,
  generateRecoveryKey,
  wrapMasterKeyWithPassphrase,
  wrapMasterKeyWithRecoveryKey,
} from '@nota/nbstore/e2ee';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { configureUrlModule, PopupWindowProvider } from '../../url';
import type { NativeAppleSignIn } from '../apple-sign-in';
import {
  AppleSignInProvider,
  configureNotaSyncModule,
  NotaSyncService,
} from '../index';
import type {
  NotaSyncMasterKeyEnvelope,
  NotaSyncRemoteWorkspace,
  StoredNotaSyncVault,
} from '../types';
import { FirstWorkspaceExistsError } from './nota-sync';
import { sealPairingKey } from './pairing';

function createMockSyncServerFetch(accountUnlock = true) {
  const wrappingKey = btoa('a'.repeat(32));
  let masterKey: NotaSyncMasterKeyEnvelope | null = null;
  const workspaces = new Map<string, NotaSyncRemoteWorkspace>();
  let activeToken = 'session-token-1';

  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname;

    if (method === 'GET' && path === '/v1/auth/providers') {
      return new Response(
        JSON.stringify({
          emailPassword: true,
          accountUnlock,
          googleOAuth: true,
          appleOAuth: true,
          blobStorageEnabled: true,
          defaultQuotaBytes: 1024 * 1024 * 1024,
          maxBlobBytes: 10 * 1024 * 1024,
        }),
        { status: 200 }
      );
    }

    if (method === 'POST' && path === '/v1/auth/apple/challenge') {
      return Response.json({ nonce: 'apple-nonce' });
    }

    if (
      method === 'POST' &&
      (path === '/v1/auth/register' ||
        path === '/v1/auth/login' ||
        path === '/v1/auth/apple' ||
        path === '/v1/auth/exchange')
    ) {
      return new Response(
        JSON.stringify({
          accessToken: activeToken,
          expiresAt: '2028-01-01T00:00:00.000Z',
          user: {
            id: 'user-alice',
            email: 'alice@example.com',
            displayName: 'Alice',
            avatarUrl: null,
          },
        }),
        { status: path === '/v1/auth/register' ? 201 : 200 }
      );
    }

    const authHeader = new Headers(init?.headers).get('Authorization');
    if (authHeader !== `Bearer ${activeToken}`) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
      });
    }

    if (method === 'GET' && path === '/v1/auth/me') {
      return new Response(
        JSON.stringify({
          user: {
            id: 'user-alice',
            email: 'alice@example.com',
            displayName: 'Alice',
            avatarUrl: null,
          },
        }),
        { status: 200 }
      );
    }

    if (method === 'POST' && path === '/v1/auth/logout') {
      activeToken = 'revoked';
      return new Response(null, { status: 204 });
    }

    if (method === 'GET' && path === '/v1/account/quota') {
      return new Response(
        JSON.stringify({
          usedBytes: 4096,
          quotaBytes: 1024 * 1024 * 1024,
          maxBlobBytes: 10 * 1024 * 1024,
          blobStorageEnabled: true,
        }),
        { status: 200 }
      );
    }

    if (method === 'GET' && path === '/v1/keys/account') {
      if (!accountUnlock) return new Response(null, { status: 503 });
      return Response.json({ accountId: 'user-alice', wrappingKey });
    }

    if (method === 'GET' && path === '/v1/keys/master') {
      if (!masterKey) {
        return new Response(JSON.stringify({ error: 'Not initialized' }), {
          status: 404,
        });
      }
      return new Response(JSON.stringify(masterKey), { status: 200 });
    }

    if (method === 'PUT' && path === '/v1/keys/master') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        expectedVersion: number;
        passphraseEnvelope: NotaSyncMasterKeyEnvelope['passphraseEnvelope'];
        recoveryEnvelope: NotaSyncMasterKeyEnvelope['recoveryEnvelope'];
      };
      if (body.expectedVersion !== (masterKey?.version ?? 0)) {
        return new Response(null, { status: 409 });
      }
      masterKey = {
        version: (masterKey?.version ?? 0) + 1,
        passphraseEnvelope: body.passphraseEnvelope,
        recoveryEnvelope: body.recoveryEnvelope,
        updatedAt: new Date().toISOString(),
      };
      return new Response(JSON.stringify(masterKey), { status: 200 });
    }

    if (method === 'GET' && path === '/v1/workspaces') {
      return new Response(
        JSON.stringify({ workspaces: [...workspaces.values()] }),
        { status: 200 }
      );
    }

    if (method === 'POST' && path === '/v1/workspaces') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        onlyIfEmpty?: boolean;
        id: string;
        wrappedWorkspaceKey: NotaSyncRemoteWorkspace['wrappedWorkspaceKey'];
        blobStorageMode: NotaSyncRemoteWorkspace['blobStorageMode'];
      };
      if (body.onlyIfEmpty && workspaces.size) {
        return new Response(null, { status: 409 });
      }
      const record: NotaSyncRemoteWorkspace = {
        id: body.id,
        wrappedWorkspaceKey: body.wrappedWorkspaceKey,
        blobStorageMode: body.blobStorageMode,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      workspaces.set(record.id, record);
      return new Response(JSON.stringify({ workspace: record }), {
        status: 201,
      });
    }

    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
    });
  });

  return {
    fetchMock,
    async seedPrivateVault() {
      const key = generateMasterKey();
      masterKey = {
        version: 1,
        passphraseEnvelope: await wrapMasterKeyWithPassphrase(
          key,
          'original-password'
        ),
        recoveryEnvelope: await wrapMasterKeyWithRecoveryKey(
          key,
          generateRecoveryKey()
        ),
        updatedAt: new Date().toISOString(),
      };
    },
    setAccountUnlock(enabled: boolean) {
      accountUnlock = enabled;
    },
  };
}

function createService(nativeApple?: NativeAppleSignIn) {
  const openExternal = vi.fn();
  const framework = new Framework();
  configureUrlModule(framework);
  framework.impl(PopupWindowProvider, {
    open: openExternal,
    openAuth: BUILD_CONFIG.isAndroid ? openExternal : undefined,
  });
  configureNotaSyncModule(framework);
  if (nativeApple) framework.impl(AppleSignInProvider, nativeApple);
  const provider = framework.provider();
  const service = provider.get(NotaSyncService);
  return { service, openExternal };
}

describe('NotaSyncService', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    delete (globalThis as { __apis?: unknown }).__apis;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete (globalThis as { __apis?: unknown }).__apis;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('a delayed storage check does not delay sign-in or opening notes', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    const quota = Promise.withResolvers<Response>();
    globalThis.fetch = (url, init) =>
      String(url).endsWith('/v1/account/quota')
        ? quota.promise
        : fetchMock(url, init);
    const { service } = createService();
    await service.ready;
    await service.loginWithEmail({
      email: 'alice@example.com',
      password: 'account-password-1234',
    });
    expect(service.status$.value).toBe('unlocked');
    expect(service.quota$.value).toBeNull();
    quota.resolve(Response.json({ usedBytes: 512, quotaBytes: 4096 }));
    await vi.waitFor(() => expect(service.quota$.value?.usedBytes).toBe(512));
  });

  test('clears local credentials while remote logout is still pending', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    service.setServerUrl('https://sync.example');
    await service.loginWithEmail({
      email: 'alice@example.com',
      password: 'account-password-1234',
    });
    await service.ensureRemoteWorkspace('ws_personal', 'nota-s3');
    const { accessToken } = service.getCredentialsForWorkspace('ws_personal');
    expect(accessToken).toBeTruthy();
    const logout = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(logout.promise);

    const signedOut = service.signOut();
    expect(service.status$.value).toBe('signed-out');
    expect(service.user$.value).toBeNull();
    expect(service.getCredentialsForWorkspace('ws_personal')).toMatchObject({
      accessToken: null,
      workspaceKey: null,
    });
    await signedOut;
    expect(localStorage.getItem('nota-sync-web-session:v1')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sync.example/v1/auth/logout',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      })
    );
    logout.reject(new Error('Offline'));
  });

  test('Android can retry immediately after a browser failure and receive a callback during launch', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isElectron: false,
      isAndroid: true,
      isWeb: false,
    });
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service, openExternal } = createService();
    await service.ready;
    openExternal.mockRejectedValueOnce(
      new Error('Could not open Google sign-in.')
    );
    await expect(service.signInWithGoogle()).rejects.toThrow('Could not open');
    expect(service.status$.value).toBe('signed-out');
    expect(service.error$.value).toContain('Could not open');
    const state = new URL(openExternal.mock.calls[0][0]).searchParams.get(
      'state'
    );
    expect(
      service.handleMobileCallback(
        'nota://auth/callback?code=late&state=' + state
      )
    ).toBe(false);

    openExternal.mockImplementationOnce(async (url: string) => {
      const next = new URL(url).searchParams.get('state');
      expect(next).not.toBe(state);
      expect(
        service.handleMobileCallback(
          'nota://auth/callback?code=one-time&state=' + next
        )
      ).toBe(true);
    });
    await service.signInWithGoogle();
    expect(service.error$.value).toBeNull();
    expect(service.user$.value).toBeTruthy();
  });

  test.each(['isAndroid', 'isIOS'] as const)(
    'returns from mobile OAuth only for the active %s sync flow',
    async platform => {
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isElectron: false,
        isNative: true,
        isWeb: false,
        [platform]: true,
      });
      try {
        const { fetchMock } = createMockSyncServerFetch();
        globalThis.fetch = fetchMock;
        const { service, openExternal } = createService();
        await service.ready;
        service.setServerUrl('https://sync.example');
        const login = service.signInWithGoogle();
        await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
        const start = new URL(openExternal.mock.calls[0][0]);
        expect(start.searchParams.get('redirect_uri')).toBe(
          'nota://auth/callback'
        );
        expect(start.searchParams.has('privacy_policy_accepted')).toBe(false);
        const state = start.searchParams.get('state');
        const url = 'nota://auth/callback?code=one-time&state=' + state;
        expect(service.handleMobileCallback(url + 'stale')).toBe(false);
        expect(
          service.handleMobileCallback(url.replace('auth/', 'other/'))
        ).toBe(false);
        expect(service.handleMobileCallback(url)).toBe(true);
        expect(service.handleMobileCallback(url)).toBe(false);
        await login;
        expect(service.pendingRecoveryKey$.value).toBeNull();
        expect(service.status$.value).toBe('unlocked');
      } finally {
        vi.unstubAllGlobals();
      }
    }
  );

  test('asks new Google users for consent only after a matching callback', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isElectron: false,
      isNative: true,
      isIOS: true,
      isWeb: false,
    });
    try {
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;
      const { service, openExternal } = createService();
      await service.ready;
      service.setServerUrl('https://sync.example');
      const login = service.signInWithGoogle();
      await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
      const state = new URL(openExternal.mock.calls[0][0]).searchParams.get(
        'state'
      );
      const callback =
        'nota://auth/callback?error=privacy_policy_required&state=' + state;
      expect(service.handleMobileCallback(callback + 'stale')).toBe(false);
      expect(service.handleMobileCallback(callback)).toBe(true);
      await expect(login).resolves.toBe('privacy-policy-required');
      expect(service.status$.value).toBe('signed-out');
      expect(service.user$.value).toBeNull();
      expect(service.error$.value).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('native Apple sign-in', () => {
    beforeEach(() => {
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isElectron: false,
        isIOS: true,
        isWeb: false,
      });
    });

    test('exchanges the native code with its original challenge and opens the account', async () => {
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;
      const signInWithApple = vi.fn(async () => ({ code: 'apple-code' }));
      const { service, openExternal } = createService({ signInWithApple });
      await service.ready;
      await service.refreshProviders();
      await service.signInWithApple(true);

      const server = service.serverUrl$.value;
      expect(fetchMock).toHaveBeenCalledWith(
        server + '/v1/auth/apple/challenge',
        expect.objectContaining({ method: 'POST', body: '{}' })
      );
      expect(signInWithApple).toHaveBeenCalledExactlyOnceWith({
        nonce: 'apple-nonce',
      });
      const exchange = fetchMock.mock.calls.find(
        ([url]) => url === server + '/v1/auth/apple'
      )?.[1];
      expect(exchange?.method).toBe('POST');
      expect(new Headers(exchange?.headers).has('Authorization')).toBe(false);
      expect(JSON.parse(String(exchange?.body))).toEqual({
        code: 'apple-code',
        nonce: 'apple-nonce',
        privacyPolicyAccepted: true,
        deviceName: 'Nota iOS',
        installationId: expect.any(String),
      });
      expect(openExternal).not.toHaveBeenCalled();
      expect(service.status$.value).toBe('unlocked');
      expect(service.pendingRecoveryKey$.value).toBeNull();
    });

    test('cancellation is silent and a retry preserves a private vault', async () => {
      const { fetchMock, seedPrivateVault } = createMockSyncServerFetch();
      await seedPrivateVault();
      globalThis.fetch = fetchMock;
      const signInWithApple = vi
        .fn()
        .mockRejectedValueOnce({ code: 'CANCELED' })
        .mockResolvedValueOnce({ code: 'apple-code' });
      const { service } = createService({ signInWithApple });
      await service.ready;
      await service.refreshProviders();
      await expect(service.signInWithApple(true)).resolves.toBe('cancelled');
      expect(service.error$.value).toBeNull();
      expect(service.status$.value).toBe('signed-out');
      expect(fetchMock).not.toHaveBeenCalledWith(
        expect.stringMatching(/apple$/),
        expect.anything()
      );

      await service.signInWithApple(true);
      expect(service.status$.value).toBe('signed-in-locked');
      expect(service.pendingRecoveryKey$.value).toBeNull();
      expect(
        fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')
      ).toBe(false);
    });

    test('discards a native result returned after sign-out', async () => {
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;
      const native = Promise.withResolvers<{ code: string }>();
      const signInWithApple = vi.fn(() => native.promise);
      const { service } = createService({ signInWithApple });
      await service.ready;
      await service.refreshProviders();
      const login = service.signInWithApple(true);
      await vi.waitFor(() => expect(signInWithApple).toHaveBeenCalledOnce());
      await service.signOut();
      native.resolve({ code: 'stale' });
      await expect(login).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchMock).not.toHaveBeenCalledWith(
        expect.stringMatching(/apple$/),
        expect.anything()
      );
      expect(service.status$.value).toBe('signed-out');
      expect(service.user$.value).toBeNull();
      expect(service.error$.value).toBeNull();
    });

    test('requires server and platform support before requesting a challenge', async () => {
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;
      const signInWithApple = vi.fn();
      const { service } = createService({ signInWithApple });
      await service.ready;
      const providers = await service.refreshProviders();
      service.providers$.next({ ...providers!, appleOAuth: false });
      await expect(service.signInWithApple(true)).rejects.toThrow(
        'unavailable'
      );
      service.providers$.next(providers);
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isIOS: false,
        isWeb: true,
      });
      await expect(service.signInWithApple(true)).rejects.toThrow(
        'unavailable'
      );
      expect(signInWithApple).not.toHaveBeenCalled();
      expect(
        fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')
      ).toBe(false);
    });
  });

  test('pairs a locked device, verifies the workspace key and discards canceled or stale requests', async () => {
    const { fetchMock, seedPrivateVault } = createMockSyncServerFetch(false);
    await seedPrivateVault();
    globalThis.fetch = fetchMock;
    const { service: sender } = createService();
    await sender.ready;
    expect(sender.pairingAvailable$.value).toBe(false);
    await sender.registerWithEmail({
      privacyPolicyAccepted: true,
      email: 'alice@example.com',
      password: 'original-password',
    });
    const { workspaceKey } = await sender.ensureRemoteWorkspace(
      'ws1',
      'nota-s3'
    );
    const { service: receiver } = createService();
    await receiver.ready;
    expect(receiver.status$.value).toBe('signed-in-locked');
    await expect(receiver.startPairing()).rejects.toThrow();

    for (const service of [sender, receiver]) {
      fetchMock.mockResolvedValueOnce(Response.json({ pairing: true }));
      await service.refreshProviders();
    }
    const requestId = 'A'.repeat(43);
    const start = () => {
      fetchMock.mockResolvedValueOnce(
        Response.json(
          { requestId, expiresAt: new Date(Date.now() + 300000).toISOString() },
          { status: 201 }
        )
      );
      return receiver.startPairing();
    };
    await expect(sender.startPairing()).rejects.toThrow();
    await expect(receiver.approvePairing('bad')).rejects.toThrow();

    const first = await start();
    const counterfeit = await sealPairingKey(
      first.qrText,
      'user-alice',
      new Uint8Array(32)
    );
    fetchMock.mockResolvedValueOnce(Response.json(counterfeit));
    await expect(receiver.claimPairing()).rejects.toThrow();
    expect(receiver.status$.value).toBe('signed-in-locked');
    expect(receiver.getCredentialsForWorkspace('ws1').workspaceKey).toBeNull();

    const { qrText } = await start();
    fetchMock.mockResolvedValueOnce(
      Response.json({ pending: true }, { status: 202 })
    );
    await expect(receiver.claimPairing()).resolves.toBe(false);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await sender.approvePairing(qrText);
    const payload = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body));
    expect(Object.keys(payload).sort()).toEqual([
      'ciphertext',
      'iv',
      'receiverPublicKey',
      'requestId',
      'senderPublicKey',
    ]);
    expect(payload.receiverPublicKey).toBe(qrText.split('.')[2]);
    fetchMock.mockResolvedValueOnce(Response.json(payload));
    await expect(receiver.claimPairing()).resolves.toBe(true);
    expect(receiver.status$.value).toBe('unlocked');
    expect(receiver.getCredentialsForWorkspace('ws1').workspaceKey).toEqual(
      workspaceKey
    );
    expect(
      JSON.parse(localStorage.getItem('nota-sync-web-session:v1')!).amkBase64
    ).toBeNull();
    await expect(receiver.claimPairing()).rejects.toThrow();
    await receiver.lock();
    await start();
    fetchMock.mockResolvedValueOnce(
      Response.json({ pending: true }, { status: 202 })
    );
    const claim = receiver.claimPairing();
    receiver.cancelPairing();
    await expect(claim).rejects.toThrow();
    await start();
    await receiver.signOut();
    await expect(receiver.claimPairing()).rejects.toThrow();
    expect(receiver.status$.value).toBe('signed-out');
  });

  test.each(['passphrase', 'recovery key'])(
    'discards a pending %s unlock when the session expires',
    async method => {
      globalThis.fetch = createMockSyncServerFetch().fetchMock;
      vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isElectron: true });
      const setVault = vi.fn(async (vault: StoredNotaSyncVault) => vault);
      vi.stubGlobal('__apis', {
        notaSync: { getVault: async () => null, setVault, clearVault: vi.fn() },
      });
      const { service } = createService();
      await service.ready;
      const password = 'account-password-1234';
      await service.loginWithEmail({ email: 'alice@example.com', password });
      const { recoveryKeyFormatted } = await service.regenerateRecoveryKey();
      await service.lock();
      setVault.mockClear();

      const unlock =
        method === 'passphrase'
          ? service.unlockWithPassphrase(password)
          : service.unlockWithRecoveryKey(recoveryKeyFormatted);
      await service.handleUnauthorized();
      await expect(unlock).rejects.toMatchObject({ name: 'AbortError' });
      expect(service.status$.value).toBe('signed-out');
      expect(service.error$.value).toMatch(/session expired/i);
      expect(setVault).not.toHaveBeenCalled();
    }
  );

  test('starts sync on email signup and supports optional recovery and passphrase rotation', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;

    const { service } = createService();
    await service.ready;
    service.setServerUrl('https://sync.example');

    // 1-step registration derives a separate login secret (never sending raw password)
    // and automatically initializes & unlocks E2EE keys locally.
    const result = await service.registerWithEmail({
      privacyPolicyAccepted: true,
      email: 'alice@example.com',
      password: 'account-password-1234',
      displayName: 'Alice',
    });
    expect(result.verificationRequired).toBe(false);
    expect(service.status$.value).toBe('unlocked');
    expect(service.pendingRecoveryKey$.value).toBeNull();
    const { recoveryKeyFormatted } = await service.regenerateRecoveryKey();
    expect(recoveryKeyFormatted).toMatch(/^NOTA-/);
    expect(service.pendingRecoveryKey$.value).toBe(recoveryKeyFormatted);
    await service.confirmRecoveryKey();
    expect(service.pendingRecoveryKey$.value).toBeNull();
    expect(service.status$.value).toBe('unlocked');
    expect(service.user$.value?.email).toBe('alice@example.com');
    expect(service.quota$.value?.quotaBytes).toBe(1024 * 1024 * 1024);

    // Verify raw user password was never transmitted to /v1/auth/register.
    const registerCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/v1/auth/register')
    );
    expect(String(registerCall?.[1]?.body ?? '')).not.toContain(
      'account-password-1234'
    );

    // Register an encrypted workspace and capture its raw workspace key.
    const { workspaceKey: originalWk } = await service.ensureRemoteWorkspace(
      'ws_personal',
      'nota-s3'
    );
    expect(originalWk.byteLength).toBe(32);
    expect(
      service.getCredentialsForWorkspace('ws_personal').workspaceKey
    ).toEqual(originalWk);

    // Locking immediately wipes in-memory workspace keys.
    await service.lock();
    expect(service.status$.value).toBe('signed-in-locked');
    expect(service.getCredentialsForWorkspace('ws_personal').workspaceKey).toBe(
      null
    );
    expect(service.getCredentialsForWorkspace('ws_personal').accessToken).toBe(
      null
    );

    // Wrong passphrase fails cleanly without unlocking.
    await expect(service.unlockWithPassphrase('wrong-pass')).rejects.toThrow(
      /incorrect sync passphrase/i
    );
    expect(service.status$.value).toBe('signed-in-locked');

    // Original account password unlocks the exact same 256-bit workspace key.
    await service.unlockWithPassphrase('account-password-1234');
    expect(service.status$.value).toBe('unlocked');
    expect(service.getWorkspaceKey('ws_personal')).toEqual(originalWk);

    // Recovery key also unlocks the exact same 256-bit workspace key.
    await service.lock();
    await service.unlockWithRecoveryKey(recoveryKeyFormatted);
    expect(service.status$.value).toBe('unlocked');
    expect(service.getWorkspaceKey('ws_personal')).toEqual(originalWk);

    // Rotate passphrase and verify old passphrase fails while new passphrase unlocks same WK.
    await service.changePassphrase('brand-new-rotated-passphrase');
    await service.lock();
    await expect(
      service.unlockWithPassphrase('account-password-1234')
    ).rejects.toThrow(/incorrect sync passphrase/i);
    await service.unlockWithPassphrase('brand-new-rotated-passphrase');
    expect(service.getWorkspaceKey('ws_personal')).toEqual(originalWk);

    // Regenerate recovery key and verify old recovery key fails while new one unlocks same WK.
    const { recoveryKeyFormatted: newRecoveryKey } =
      await service.regenerateRecoveryKey();
    expect(newRecoveryKey).not.toBe(recoveryKeyFormatted);
    await service.lock();
    await expect(
      service.unlockWithRecoveryKey(recoveryKeyFormatted)
    ).rejects.toThrow(/did not match/i);
    await service.unlockWithRecoveryKey(newRecoveryKey);
    expect(service.getWorkspaceKey('ws_personal')).toEqual(originalWk);

    // Sign out clears everything.
    await service.signOut();
    expect(service.status$.value).toBe('signed-out');
    expect(service.user$.value).toBeNull();
    expect(service.getWorkspaceKey('ws_personal')).toBeNull();
  });

  test('requires the verification code before creating an email vault', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ verificationRequired: true }), {
        status: 202,
      })
    );
    const credentials = {
      privacyPolicyAccepted: true,
      email: 'alice@example.com',
      password: 'account-password-1234',
    };
    await expect(
      service.registerWithEmail({
        ...credentials,
        privacyPolicyAccepted: false,
      })
    ).rejects.toThrow(/Privacy Policy/);
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).endsWith('/v1/auth/register')
      )
    ).toBe(false);
    expect(await service.registerWithEmail(credentials)).toEqual({
      verificationRequired: true,
    });
    expect(service.status$.value).toBe('signed-out');
    expect(service.user$.value).toBeNull();
    expect(service.pendingRecoveryKey$.value).toBeNull();
    await service.registerWithEmail({
      ...credentials,
      verificationCode: '01234567',
    });
    expect(service.pendingRecoveryKey$.value).toBeNull();
    expect(service.status$.value).toBe('unlocked');
    const requests = fetchMock.mock.calls
      .filter(([url]) => String(url).endsWith('/v1/auth/register'))
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(requests[0].privacyPolicyAccepted).toBe(true);
    expect(requests[0].supportsShortCode).toBe(true);
    expect(requests[0].installationId).toMatch(/^[a-f0-9-]{36}$/);
    expect(requests[1]).toEqual({
      ...requests[0],
      verificationCode: '01234567',
    });
    expect(requests[1].password).not.toBe(credentials.password);
  });

  test('preserves private vaults on reset and only adds account unlock by explicit choice', async () => {
    const { fetchMock, setAccountUnlock, seedPrivateVault } =
      createMockSyncServerFetch(false);
    await seedPrivateVault();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    const email = 'alice@example.com';
    await service.loginWithEmail({ email, password: 'original-password' });
    expect(service.pendingRecoveryKey$.value).toBeNull();
    const { recoveryKeyFormatted: key } = await service.regenerateRecoveryKey();
    expect(service.pendingRecoveryKey$.value).toBe(key);
    await service.confirmRecoveryKey();
    const { workspaceKey } = await service.ensureRemoteWorkspace(
      'ws1',
      'nota-s3'
    );
    const expected = workspaceKey.slice();
    await service.signOut();
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 202 })
    );
    await service.requestPasswordReset(email);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await service.resetPassword(email, '01234567', 'brand-new-password');
    expect(
      fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)
    ).toEqual(['/v1/auth/forgot-password', '/v1/auth/reset-password']);
    const body = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(body).toEqual({
      email,
      code: '01234567',
      password: expect.stringMatching(/^v1\./),
    });
    await service.loginWithEmail({ email, password: 'brand-new-password' });
    expect(service.status$.value).toBe('signed-in-locked');
    expect(service.pendingRecoveryKey$.value).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')
    ).toBe(false);
    await service.unlockWithRecoveryKey(key);
    expect(service.getWorkspaceKey('ws1')).toEqual(expected);
    setAccountUnlock(true);
    await service.refreshProviders();
    expect(service.canEnableAccountUnlock$.value).toBe(true);
    await service.enableAccountUnlock();
    expect(service.accountUnlockEnabled$.value).toBe(true);
    await service.signOut();
    await service.loginWithEmail({ email, password: 'brand-new-password' });
    expect(service.getWorkspaceKey('ws1')).toEqual(expected);
    await service.lock();
    await service.unlockWithRecoveryKey(key);
    expect(service.getWorkspaceKey('ws1')).toEqual(expected);
  });

  test('a locked device can retry after the original device enables account sync', async () => {
    const { fetchMock, seedPrivateVault } = createMockSyncServerFetch();
    await seedPrivateVault();
    globalThis.fetch = fetchMock;
    const original = createService().service;
    const phone = createService().service;
    await Promise.all([original.ready, phone.ready]);
    const email = 'alice@example.com';
    await original.loginWithEmail({ email, password: 'original-password' });
    const { workspaceKey } = await original.ensureRemoteWorkspace('existing');
    await phone.loginWithEmail({ email, password: 'new-password' });
    fetchMock.mockClear();
    const { signal } = new AbortController();
    expect(await phone.hasAccountUnlock(signal)).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
    await phone.retryAccountSync();
    expect(phone.status$.value).toBe('signed-in-locked');
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')
    ).toBe(false);
    await original.enableAccountUnlock();
    expect(await phone.hasAccountUnlock(signal)).toBe(true);
    const resume = phone.pauseApprovalChecks();
    await phone.refreshRemoteWorkspaces({ openFirst: true });
    expect(phone.status$.value).toBe('signed-in-locked');
    resume();
    await phone.refreshRemoteWorkspaces({ openFirst: true });
    expect(phone.pendingWorkspaceOpen$.value).toBe(true);
    expect(phone.status$.value).toBe('unlocked');
    expect(phone.getWorkspaceKey('existing')).toEqual(workspaceKey);
    expect(phone.pendingRecoveryKey$.value).toBeNull();
    await phone.lock();
    await phone.refreshRemoteWorkspaces({ openFirst: true });
    expect(phone.status$.value).toBe('signed-in-locked');
  });

  test('reopens the same workspace across fresh email, Google and restored web sessions', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isAndroid: true,
      isElectron: false,
    });
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    const credentials = {
      email: 'alice@example.com',
      password: 'account-password-1234',
    };
    await service.registerWithEmail({
      ...credentials,
      privacyPolicyAccepted: true,
    });
    const { workspaceKey } = await service.ensureRemoteWorkspace('ws1');
    await service.signOut();
    const second = createService();
    await second.service.ready;
    await second.service.loginWithEmail(credentials);
    expect(second.service.getWorkspaceKey('ws1')).toEqual(workspaceKey);
    await second.service.signOut();
    const third = createService();
    await third.service.ready;
    third.openExternal.mockImplementationOnce(async (url: string) => {
      const state = new URL(url).searchParams.get('state');
      third.service.handleMobileCallback(
        'nota://auth/callback?code=one-time&state=' + state
      );
    });
    await third.service.signInWithGoogle();
    expect(third.service.getWorkspaceKey('ws1')).toEqual(workspaceKey);
    expect(third.service.pendingRecoveryKey$.value).toBeNull();
    const stored = JSON.parse(
      localStorage.getItem('nota-sync-web-session:v1')!
    );
    expect(stored.amkBase64).toBeNull();
    expect(stored.wrappingKey).toBeUndefined();
    const restored = createService().service;
    await restored.ready;
    expect(restored.getWorkspaceKey('ws1')).toEqual(workspaceKey);
    expect(restored.pendingWorkspaceOpen$.value).toBe(true);
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
    ).toHaveLength(1);
  });

  test('a second device opens the first workspace once its key is available', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const desktop = createService().service;
    const phone = createService().service;
    await Promise.all([desktop.ready, phone.ready]);
    const credentials = {
      email: 'alice@example.com',
      password: 'account-password-1234',
    };
    await desktop.loginWithEmail(credentials);
    await phone.loginWithEmail(credentials);
    expect(phone.pendingWorkspaceOpen$.value).toBe(false);
    const { workspaceKey } = await desktop.ensureRemoteWorkspace('desktop');
    await phone.refreshRemoteWorkspaces({ openFirst: true });
    expect(phone.getWorkspaceKey('desktop')).toEqual(workspaceKey);
    expect(phone.pendingWorkspaceOpen$.value).toBe(true);
    phone.pendingWorkspaceOpen$.next(false);
    await phone.refreshRemoteWorkspaces({ openFirst: true });
    expect(phone.pendingWorkspaceOpen$.value).toBe(false);
  });

  test('simultaneous first sign-ins converge on one master key and workspace', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const first = createService().service;
    const second = createService().service;
    await Promise.all([first.ready, second.ready]);
    const credentials = {
      email: 'alice@example.com',
      password: 'account-password-1234',
    };
    await Promise.all([
      first.loginWithEmail(credentials),
      second.loginWithEmail(credentials),
    ]);
    expect(first.status$.value).toBe('unlocked');
    expect(second.status$.value).toBe('unlocked');
    const { workspaceKey } = await first.ensureRemoteWorkspace(
      'first',
      'nota-s3',
      true
    );
    await expect(
      second.ensureRemoteWorkspace('second', 'nota-s3', true)
    ).rejects.toBeInstanceOf(FirstWorkspaceExistsError);
    expect(second.getWorkspaceKey('first')).toEqual(workspaceKey);
    expect(second.getWorkspaceKey('second')).toBeNull();
    expect(second.remoteWorkspaces$.value.map(ws => ws.id)).toEqual(['first']);
  });

  test('delayed account responses cannot clear or replace a new session', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    const credentials = {
      email: 'alice@example.com',
      password: 'account-password-1234',
    };
    await service.loginWithEmail(credentials);
    let resolveWorkspaces!: (response: Response) => void;
    let resolveQuota!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveWorkspaces = resolve;
        })
    );
    fetchMock.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveQuota = resolve;
        })
    );
    const oldRequests = Promise.allSettled([
      service.refreshRemoteWorkspaces(),
      service.refreshQuota(),
    ]);
    await service.signOut();
    await service.loginWithEmail(credentials);
    await service.ensureRemoteWorkspace('current');
    resolveWorkspaces(Response.json({ workspaces: [] }));
    resolveQuota(new Response(null, { status: 401 }));
    await oldRequests;
    expect(service.status$.value).toBe('unlocked');
    expect(service.remoteWorkspaces$.value.map(ws => ws.id)).toEqual([
      'current',
    ]);
  });

  test('automatically resumes account sync on reconnect after offline startup', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    await service.loginWithEmail({
      email: 'alice@example.com',
      password: 'account-password-1234',
    });
    const { workspaceKey } = await service.ensureRemoteWorkspace('ws1');
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline'));
    const restored = createService().service;
    await restored.ready;
    expect(restored.status$.value).toBe('signed-in-needs-setup');
    globalThis.fetch = fetchMock;
    await restored.refreshRemoteWorkspaces({ openFirst: true });
    expect(restored.getWorkspaceKey('ws1')).toEqual(workspaceKey);
    expect(restored.pendingWorkspaceOpen$.value).toBe(true);
  });

  test('email setup waits for account unlock so password resets can still recover notes', async () => {
    const { fetchMock, setAccountUnlock } = createMockSyncServerFetch(false);
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    await expect(
      service.loginWithEmail({
        email: 'alice@example.com',
        password: 'account-password-1234',
      })
    ).rejects.toThrow();
    expect(service.status$.value).toBe('signed-in-needs-setup');
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')
    ).toBe(false);
    setAccountUnlock(true);
    await service.retryAccountSync();
    expect(service.accountUnlockEnabled$.value).toBe(true);
  });

  test('retries Google setup without creating an inaccessible vault while account unlock is unavailable', async () => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      isAndroid: true,
      isElectron: false,
    });
    const { fetchMock, setAccountUnlock } = createMockSyncServerFetch(false);
    globalThis.fetch = fetchMock;
    const { service, openExternal } = createService();
    await service.ready;
    openExternal.mockImplementationOnce(async (url: string) => {
      const state = new URL(url).searchParams.get('state');
      service.handleMobileCallback(
        'nota://auth/callback?code=one-time&state=' + state
      );
    });
    await expect(service.signInWithGoogle()).rejects.toThrow();
    expect(service.status$.value).toBe('signed-in-needs-setup');
    expect(service.pendingRecoveryKey$.value).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')
    ).toBe(false);
    setAccountUnlock(true);
    await service.retryAccountSync();
    expect(service.status$.value).toBe('unlocked');
  });

  test('clears the session only after confirmed deletion, keeping local data', async () => {
    const { fetchMock } = createMockSyncServerFetch();
    globalThis.fetch = fetchMock;
    const { service } = createService();
    await service.ready;
    await service.loginWithEmail({
      email: 'alice@example.com',
      password: 'account-password-1234',
    });
    await service.ensureRemoteWorkspace('ws1', 'nota-s3');
    localStorage.setItem('local-workspace', 'preserved');
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 202 })
    );
    await service.requestDeletionCode();
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/v1\/account\/delete-code$/
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Invalid code' }), { status: 400 })
    );
    await expect(service.deleteAccount('00000000')).rejects.toThrow(
      'Invalid code'
    );
    expect(service.status$.value).toBe('unlocked');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await service.deleteAccount('01234567');
    const [url, init] = fetchMock.mock.calls[2];
    expect(String(url)).toMatch(/\/v1\/account$/);
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBe(JSON.stringify({ code: '01234567' }));
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer session-token-1'
    );
    expect(service.status$.value).toBe('signed-out');
    expect(service.user$.value).toBeNull();
    expect(service.getWorkspaceKey('ws1')).toBeNull();
    expect(localStorage.getItem('local-workspace')).toBe('preserved');
    expect(localStorage.getItem('nota-sync-web-session:v1')).toBeNull();
  });

  describe('desktop Apple sign-in', () => {
    async function setup() {
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isElectron: true,
        isIOS: false,
        isWeb: false,
      });
      const api = {
        getVault: async () => null,
        setVault: vi.fn(),
        beginLoopbackFlow: vi.fn(async () => ({
          flowId: crypto.randomUUID(),
          redirectUri: 'http://127.0.0.1:41013/auth/callback',
        })),
        pollLoopbackFlow:
          vi.fn<() => Promise<{ code?: string; error?: string } | null>>(),
        cancelLoopbackFlow: vi.fn(async () => undefined),
      };
      vi.stubGlobal('__apis', { notaSync: api });
      const { service, openExternal } = createService();
      await service.ready;
      await service.refreshProviders();
      fetchMock.mockClear();
      return { service, openExternal, fetchMock, api };
    }

    test('cancels the browser wait, ignores a late callback and allows an immediate retry', async () => {
      const { service, openExternal, fetchMock, api } = await setup();
      const late = Promise.withResolvers<{ code: string }>();
      api.pollLoopbackFlow.mockReturnValueOnce(late.promise);
      const login = service.signInWithApple(true);
      await vi.waitFor(() =>
        expect(api.pollLoopbackFlow).toHaveBeenCalledOnce()
      );
      const flow = new URL(openExternal.mock.calls[0][0]).searchParams.get(
        'state'
      );
      const pending = service.pendingDesktopAppleSignIn$.value;
      expect(pending).toBeTruthy();
      pending!.cancel();
      await expect(login).resolves.toBe('cancelled');
      expect(api.cancelLoopbackFlow).toHaveBeenCalledExactlyOnceWith(flow);
      expect(service.pendingDesktopAppleSignIn$.value).toBeNull();
      expect(service.status$.value).toBe('signed-out');
      expect(service.error$.value).toBeNull();

      api.pollLoopbackFlow.mockResolvedValueOnce({ error: 'access_denied' });
      const retry = service.signInWithApple(true);
      await vi.waitFor(() => expect(openExternal).toHaveBeenCalledTimes(2));
      late.resolve({ code: 'stale-ticket' });
      pending!.cancel();
      await expect(retry).resolves.toBe('cancelled');
      expect(api.pollLoopbackFlow).toHaveBeenCalledTimes(2);
      expect(api.cancelLoopbackFlow).toHaveBeenCalledTimes(2);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(api.setVault).not.toHaveBeenCalled();
    });

    test.each(['callback', 'exchange'])(
      'reports sanitized verification errors from the %s and releases the listener',
      async stage => {
        const { service, api, fetchMock } = await setup();
        if (stage === 'exchange') {
          api.pollLoopbackFlow.mockResolvedValueOnce({ code: 'ticket' });
          fetchMock.mockResolvedValueOnce(
            Response.json(
              {
                code: 'APPLE_VERIFICATION_FAILED',
                error: 'Internal provider details',
              },
              { status: 401 }
            )
          );
        } else {
          api.pollLoopbackFlow.mockResolvedValueOnce({
            error: 'apple_verification_failed',
          });
        }

        const message =
          'Could not verify your Apple sign-in. Please try again.';
        await expect(service.signInWithApple(true)).rejects.toThrow(message);
        expect(service.error$.value).toBe(message);
        expect(service.status$.value).toBe('signed-out');
        expect(service.pendingDesktopAppleSignIn$.value).toBeNull();
        expect(fetchMock).toHaveBeenCalledTimes(stage === 'exchange' ? 1 : 0);
        expect(api.cancelLoopbackFlow).toHaveBeenCalledOnce();
        expect(api.setVault).not.toHaveBeenCalled();
      }
    );

    test.each([
      ['access_denied', 'cancelled'],
      ['PRIVACY_POLICY_REQUIRED', 'privacy-policy-required'],
    ])('recognizes %s during the exchange', async (code, result) => {
      const { service, api, fetchMock } = await setup();
      api.pollLoopbackFlow.mockResolvedValueOnce({ code: 'ticket' });
      fetchMock.mockResolvedValueOnce(
        Response.json({ code, error: 'Provider details' }, { status: 400 })
      );
      await expect(service.signInWithApple(true)).resolves.toBe(result);
      expect(service.error$.value).toBeNull();
      expect(service.status$.value).toBe('signed-out');
      expect(api.setVault).not.toHaveBeenCalled();
    });
  });

  test.each(['google', 'apple'] as const)(
    'completes %s OAuth PKCE via Electron loopback and persists the vault',
    async provider => {
      const signIn =
        provider === 'apple' ? 'signInWithApple' : 'signInWithGoogle';
      const { fetchMock } = createMockSyncServerFetch();
      globalThis.fetch = fetchMock;

      const vaultHolder = { current: null as StoredNotaSyncVault | null };
      const cancelLoopbackFlow = vi.fn(async () => undefined);
      vi.stubGlobal('BUILD_CONFIG', {
        ...BUILD_CONFIG,
        isElectron: true,
        isWeb: false,
      });
      (globalThis as { __apis?: unknown }).__apis = {
        notaSync: {
          beginLoopbackFlow: vi.fn(async () => ({
            flowId: 'flow-state-1234567890abcdef1234567890',
            redirectUri: 'http://127.0.0.1:41013/auth/callback',
          })),
          cancelLoopbackFlow,
          pollLoopbackFlow: vi.fn(async () => ({
            code: 'one-time-exchange-code',
          })),
          getVault: vi.fn(async () => vaultHolder.current),
          setVault: vi.fn(async (vault: StoredNotaSyncVault) => {
            vaultHolder.current = vault;
            return vault;
          }),
          clearVault: vi.fn(async () => {
            vaultHolder.current = null;
          }),
        },
      };

      const { service, openExternal } = createService();
      await service.ready;
      service.setServerUrl('https://sync.example');
      await service.refreshProviders();
      await service[signIn](true);
      expect(cancelLoopbackFlow).toHaveBeenCalledExactlyOnceWith(
        'flow-state-1234567890abcdef1234567890'
      );

      expect(service.status$.value).toBe('unlocked');
      expect(service.pendingRecoveryKey$.value).toBeNull();
      expect(vaultHolder.current?.amkBase64).toBeTruthy();
      const { workspaceKey } = await service.ensureRemoteWorkspace(
        'ws1',
        'nota-s3'
      );
      expect(openExternal).toHaveBeenCalledTimes(1);
      vaultHolder.current = null;
      const second = createService().service;
      await second.ready;
      await second.refreshProviders();
      await second[signIn]();
      expect(second.pendingRecoveryKey$.value).toBeNull();
      expect(second.getWorkspaceKey('ws1')).toEqual(workspaceKey);
      expect(
        fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')
      ).toHaveLength(1);
      const openedUrl = new URL(openExternal.mock.calls[0]?.[0] as string);
      expect(openedUrl.pathname).toBe(`/v1/auth/${provider}/start`);
      expect(openedUrl.searchParams.get('state')).toBe(
        'flow-state-1234567890abcdef1234567890'
      );
      expect(openedUrl.searchParams.get('device_name')).toBe('Nota Desktop');
      expect(openedUrl.searchParams.get('privacy_policy_accepted')).toBe(
        'true'
      );
      expect(openedUrl.searchParams.get('redirect_uri')).toBe(
        'http://127.0.0.1:41013/auth/callback'
      );
      expect(openedUrl.searchParams.get('code_challenge')).toBeTruthy();
      const exchange = fetchMock.mock.calls.find(
        ([url]) => url === 'https://sync.example/v1/auth/exchange'
      )?.[1];
      expect(JSON.parse(String(exchange?.body))).toEqual({
        code: 'one-time-exchange-code',
        codeVerifier: expect.any(String),
        redirectUri: openedUrl.searchParams.get('redirect_uri'),
        deviceName: 'Nota Desktop',
        installationId: expect.any(String),
      });
      expect(service.user$.value?.email).toBe('alice@example.com');
      expect(vaultHolder.current).toMatchObject({
        accessToken: 'session-token-1',
      });
    }
  );
});
