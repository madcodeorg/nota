/**
 * @vitest-environment happy-dom
 */

import { Framework } from '@nota/infra';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { configureUrlModule, PopupWindowProvider, UrlService } from '../../url';
import { GoogleSession } from '../entities/google-session';
import { GoogleAuthService } from './google-auth';

const FLOW_A = 'a'.repeat(43);
const FLOW_B = 'b'.repeat(43);

type GoogleAuthApiMock = {
  beginLoopbackFlow: ReturnType<typeof vi.fn>;
  cancelLoopbackFlow: ReturnType<typeof vi.fn>;
  clearSession: ReturnType<typeof vi.fn>;
  getSession: ReturnType<typeof vi.fn>;
  pollLoopbackFlow: ReturnType<typeof vi.fn>;
  setSession: ReturnType<typeof vi.fn>;
};

function createApi(): GoogleAuthApiMock {
  return {
    beginLoopbackFlow: vi.fn(),
    cancelLoopbackFlow: vi.fn().mockResolvedValue(undefined),
    clearSession: vi.fn().mockResolvedValue({ connected: false }),
    getSession: vi.fn().mockResolvedValue(null),
    pollLoopbackFlow: vi.fn().mockResolvedValue(null),
    setSession: vi.fn().mockResolvedValue({ connected: true }),
  };
}

function createService(api: GoogleAuthApiMock) {
  const openExternal = vi.fn();
  vi.stubGlobal('BUILD_CONFIG', {
    ...BUILD_CONFIG,
    googleAuthBrokerUrl: 'https://broker.example',
    isElectron: true,
    isNative: false,
    isWeb: false,
  });
  vi.stubGlobal('__apis', { googleAuth: api });

  const framework = new Framework();
  framework.entity(GoogleSession);
  configureUrlModule(framework);
  framework.impl(PopupWindowProvider, { open: openExternal });
  framework.service(GoogleAuthService, [UrlService]);
  const service = framework.provider().get(GoogleAuthService);
  return { openExternal, service };
}

function brokerTokenResponse(accessToken: string) {
  return new Response(
    JSON.stringify({
      accessToken,
      expiresIn: 3600,
      refreshToken: `${accessToken}-refresh`,
      scopes: ['https://www.googleapis.com/auth/drive.appdata'],
      userInfo: {
        email: 'local@example.com',
        name: 'Local User',
        sub: 'local-user',
      },
    }),
    { status: 200 }
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('GoogleAuthService loopback flow ownership', () => {
  test('completes the intended broker flow through restricted IPC', async () => {
    vi.useFakeTimers();
    const api = createApi();
    api.beginLoopbackFlow.mockResolvedValue({
      flowId: FLOW_A,
      redirectUri: 'http://127.0.0.1:41013/auth/callback',
    });
    api.pollLoopbackFlow.mockResolvedValue({ brokerCode: 'broker-code' });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(brokerTokenResponse('flow-a-access'));
    vi.stubGlobal('fetch', fetchMock);
    const { openExternal, service } = createService(api);

    const connection = service.connect();
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
    const authUrl = new URL(openExternal.mock.calls[0][0] as string);
    const redirectUri = new URL(authUrl.searchParams.get('redirect_uri') ?? '');
    expect(redirectUri.searchParams.get('nota_flow')).toBe(FLOW_A);

    await vi.advanceTimersByTimeAsync(500);
    await expect(connection).resolves.toBeUndefined();
    expect(api.pollLoopbackFlow).toHaveBeenCalledWith(FLOW_A);
    expect(api.cancelLoopbackFlow).toHaveBeenCalledWith(FLOW_A);
    expect(service.session.getTokensSnapshot()?.accessToken).toBe(
      'flow-a-access'
    );
  });

  test('cancels an older connect before a replacement can persist tokens', async () => {
    vi.useFakeTimers();
    const api = createApi();
    api.beginLoopbackFlow
      .mockResolvedValueOnce({
        flowId: FLOW_A,
        redirectUri: 'http://127.0.0.1:41013/auth/callback',
      })
      .mockResolvedValueOnce({
        flowId: FLOW_B,
        redirectUri: 'http://127.0.0.1:41013/auth/callback',
      });
    api.pollLoopbackFlow.mockImplementation(async (flowId: string) =>
      flowId === FLOW_B ? { brokerCode: 'flow-b-code' } : null
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(brokerTokenResponse('flow-b-access'))
    );
    const { openExternal, service } = createService(api);

    const firstConnection = service.connect();
    const firstOutcome = firstConnection.catch(error => error as Error);
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));

    const secondConnection = service.connect();
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(500);

    await expect(secondConnection).resolves.toBeUndefined();
    await expect(firstOutcome).resolves.toMatchObject({ name: 'AbortError' });
    expect(api.cancelLoopbackFlow).toHaveBeenCalledWith(FLOW_A);
    expect(api.cancelLoopbackFlow).toHaveBeenCalledWith(FLOW_B);
    expect(service.session.getTokensSnapshot()?.accessToken).toBe(
      'flow-b-access'
    );
  });

  test('clears the registered flow when authorization times out', async () => {
    vi.useFakeTimers();
    const api = createApi();
    api.beginLoopbackFlow.mockResolvedValue({
      flowId: FLOW_A,
      redirectUri: 'http://127.0.0.1:41013/auth/callback',
    });
    const { openExternal, service } = createService(api);

    const connection = service.connect();
    const outcome = connection.catch(error => error as Error);
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    await expect(outcome).resolves.toMatchObject({ message: 'OAuth timeout' });
    expect(api.cancelLoopbackFlow).toHaveBeenCalledWith(FLOW_A);
  });

  test('waits for secure persistence before reporting connected', async () => {
    vi.useFakeTimers();
    const api = createApi();
    api.getSession.mockReturnValue(new Promise(() => {}));
    api.beginLoopbackFlow.mockResolvedValue({
      flowId: FLOW_A,
      redirectUri: 'http://127.0.0.1:41013/auth/callback',
    });
    api.pollLoopbackFlow.mockResolvedValue({ brokerCode: 'broker-code' });
    let resolvePersistence!: (value: { connected: boolean }) => void;
    api.setSession.mockReturnValue(
      new Promise(resolve => {
        resolvePersistence = resolve;
      })
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(brokerTokenResponse('durable-access'))
    );
    const { service } = createService(api);

    const connection = service.connect();
    await vi.advanceTimersByTimeAsync(500);
    await vi.waitFor(() => expect(api.setSession).toHaveBeenCalledOnce());

    expect(service.session.status$.value).toBe('connecting');
    expect(service.session.getTokensSnapshot()).toBeNull();

    resolvePersistence({ connected: true });
    await expect(connection).resolves.toBeUndefined();
    expect(service.session.status$.value).toBe('connected');
    expect(service.session.getTokensSnapshot()?.accessToken).toBe(
      'durable-access'
    );
  });

  test('surfaces secure persistence failure without claiming connected', async () => {
    vi.useFakeTimers();
    const api = createApi();
    api.getSession.mockReturnValue(new Promise(() => {}));
    api.beginLoopbackFlow.mockResolvedValue({
      flowId: FLOW_A,
      redirectUri: 'http://127.0.0.1:41013/auth/callback',
    });
    api.pollLoopbackFlow.mockResolvedValue({ brokerCode: 'broker-code' });
    api.setSession.mockRejectedValue(new Error('Secure storage write failed'));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(brokerTokenResponse('unpersisted-access'))
    );
    const { service } = createService(api);

    const connection = service.connect();
    const outcome = connection.catch(error => error as Error);
    await vi.advanceTimersByTimeAsync(500);

    await expect(outcome).resolves.toMatchObject({
      message: 'Secure storage write failed',
    });
    expect(service.session.status$.value).toBe('error');
    expect(service.session.getTokensSnapshot()).toBeNull();
  });
});

function createMobileService(
  platform: 'ios' | 'android',
  overrides: { googleAuthBrokerUrl?: string; googleClientId?: string } = {}
) {
  const openExternal = vi.fn();
  const stored = { value: null as unknown };
  const api = {
    clearSession: vi.fn(async () => {
      stored.value = null;
      return { connected: false };
    }),
    getSession: vi.fn(async () => stored.value),
    setSession: vi.fn(async (session: unknown) => {
      stored.value = session;
      return { connected: true };
    }),
  };
  vi.stubGlobal('BUILD_CONFIG', {
    ...BUILD_CONFIG,
    googleAuthBrokerUrl: overrides.googleAuthBrokerUrl ?? '',
    googleClientId: overrides.googleClientId ?? '',
    isAndroid: platform === 'android',
    isElectron: false,
    isIOS: platform === 'ios',
    isNative: false,
    isWeb: false,
  });
  vi.stubGlobal('__apis', { googleAuth: api });

  const framework = new Framework();
  framework.entity(GoogleSession);
  configureUrlModule(framework);
  framework.impl(PopupWindowProvider, {
    open: openExternal,
    openAuth: platform === 'android' ? openExternal : undefined,
  });
  framework.service(GoogleAuthService, [UrlService]);
  const service = framework.provider().get(GoogleAuthService);
  return { api, openExternal, service };
}

function makeTestIdToken(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.`;
}

describe('GoogleAuthService mobile deep-link OAuth flow', () => {
  test('dismissal of the Android browser ends the pending Drive connection', async () => {
    const { api, openExternal, service } = createMobileService('android', {
      googleAuthBrokerUrl: 'https://broker.example',
    });
    openExternal.mockRejectedValueOnce(
      new Error('Google sign-in was cancelled.')
    );
    await expect(service.connect()).rejects.toThrow('cancelled');
    expect(service.session.status$.value).toBe('error');
    expect(api.setSession).not.toHaveBeenCalled();
  });

  test.each(['ios', 'android'] as const)(
    'completes %s broker flow with device PKCE and ignores mismatched flows',
    async platform => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(brokerTokenResponse('ios-broker-access'));
      vi.stubGlobal('fetch', fetchMock);
      const { api, openExternal, service } = createMobileService(platform, {
        googleAuthBrokerUrl: 'https://broker.example',
      });

      const connection = service.connect();
      await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());

      const authUrl = new URL(openExternal.mock.calls[0][0] as string);
      expect(authUrl.origin).toBe('https://broker.example');
      const redirectUri = new URL(
        authUrl.searchParams.get('redirect_uri') ?? ''
      );
      expect(redirectUri.protocol).toBe('nota:');
      expect(redirectUri.hostname).toBe('auth');
      expect(redirectUri.pathname).toBe('/callback');
      const flowId = redirectUri.searchParams.get('nota_flow');
      expect(flowId).toBeTruthy();

      expect(
        service.handleCallbackUrl('https://example.com/auth/callback')
      ).toBe(false);
      expect(
        service.handleCallbackUrl(
          'nota://auth/callback?broker_code=wrong-code&nota_flow=wrong-flow'
        )
      ).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();

      expect(
        service.handleCallbackUrl(
          `nota://auth/callback?broker_code=ios-broker-code&nota_flow=${encodeURIComponent(flowId!)}`
        )
      ).toBe(true);

      await connection;

      const { codeVerifier } = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(codeVerifier).toMatch(/^[\w-]{43}$/);
      expect(authUrl.toString()).not.toContain(codeVerifier);
      expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
      const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(codeVerifier)
      );
      expect(authUrl.searchParams.get('code_challenge')).toBe(
        Buffer.from(hash).toString('base64url')
      );
      expect(fetchMock).toHaveBeenCalledWith(
        'https://broker.example/api/google/redeem-code',
        expect.objectContaining({
          body: JSON.stringify({ code: 'ios-broker-code', codeVerifier }),
          method: 'POST',
        })
      );
      expect(api.setSession).toHaveBeenCalledOnce();
      expect(service.session.status$.value).toBe('connected');
      expect(service.session.getTokensSnapshot()?.accessToken).toBe(
        'ios-broker-access'
      );
    }
  );

  test('completes Android direct PKCE flow via nota://auth/callback state', async () => {
    const idToken = makeTestIdToken({
      email: 'android@example.com',
      name: 'Android User',
      sub: 'android-sub',
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'android-direct-access',
          expires_in: 3600,
          id_token: idToken,
          refresh_token: 'android-refresh',
          scope: 'https://www.googleapis.com/auth/drive.appdata',
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    const { api, openExternal, service } = createMobileService('android', {
      googleClientId: 'mobile-client-id',
    });

    const connection = service.connect();
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());

    const authUrl = new URL(openExternal.mock.calls[0][0] as string);
    expect(authUrl.searchParams.get('redirect_uri')).toBe(
      'nota://auth/callback'
    );
    const state = authUrl.searchParams.get('state');
    expect(state).toBeTruthy();

    // Conflicting nota_flow & state must be dropped without resolving
    service.handleCallbackUrl(
      `nota://auth/callback?code=evil&nota_flow=other&state=${encodeURIComponent(state!)}`
    );
    expect(fetchMock).not.toHaveBeenCalled();

    service.handleCallbackUrl(
      `nota://auth/callback?code=android-code&state=${encodeURIComponent(state!)}`
    );

    await connection;

    expect(api.setSession).toHaveBeenCalledOnce();
    expect(service.session.status$.value).toBe('connected');
    expect(service.session.getTokensSnapshot()).toMatchObject({
      accessToken: 'android-direct-access',
      refreshMode: 'google',
      refreshToken: 'android-refresh',
    });
    expect(service.session.userInfo$.value?.email).toBe('android@example.com');
  });

  test('clears pending mobile listener on disconnect and rejects callback errors', async () => {
    const { openExternal, service } = createMobileService('ios', {
      googleAuthBrokerUrl: 'https://broker.example',
    });

    const abortedConnect = service.connect();
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledOnce());
    const authUrl = new URL(openExternal.mock.calls[0][0] as string);
    const flowId = new URL(
      authUrl.searchParams.get('redirect_uri') ?? ''
    ).searchParams.get('nota_flow')!;

    await service.disconnect();
    await expect(abortedConnect).rejects.toThrow();

    // Late callback after disconnect must be ignored cleanly
    expect(
      service.handleCallbackUrl(
        `nota://auth/callback?broker_code=late-code&nota_flow=${encodeURIComponent(flowId)}`
      )
    ).toBe(false);

    // Second connect receives an OAuth error parameter
    const errorConnect = service.connect();
    await vi.waitFor(() => expect(openExternal).toHaveBeenCalledTimes(2));
    const authUrl2 = new URL(openExternal.mock.calls[1][0] as string);
    const flowId2 = new URL(
      authUrl2.searchParams.get('redirect_uri') ?? ''
    ).searchParams.get('nota_flow')!;

    service.handleCallbackUrl(
      `nota://auth/callback?error=access_denied&nota_flow=${encodeURIComponent(flowId2)}`
    );

    await expect(errorConnect).rejects.toThrow('OAuth error: access_denied');
    expect(service.session.status$.value).toBe('error');
  });
});
