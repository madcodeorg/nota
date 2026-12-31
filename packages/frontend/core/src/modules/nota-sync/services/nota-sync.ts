import { LiveData, Service } from '@nota/infra';
import {
  base64ToBytes,
  bytesToBase64,
  formatRecoveryKey,
  generateMasterKey,
  generateRecoveryKey,
  generateWorkspaceKey,
  type NotaSyncCredentials,
  parseRecoveryKey,
  unwrapMasterKeyWithPassphrase,
  unwrapMasterKeyWithRecoveryKey,
  unwrapWorkspaceKey,
  wrapMasterKeyWithPassphrase,
  wrapMasterKeyWithRecoveryKey,
  wrapWorkspaceKey,
} from '@nota/nbstore/e2ee';

import type { UrlService } from '../../url';
import { canSignInWithApple, type NativeAppleSignIn } from '../apple-sign-in';
import { canOpenBilling, checkedBillingUrl } from '../billing';
import type {
  NotaSyncBlobStorageMode,
  NotaSyncDevice,
  NotaSyncMasterKeyEnvelope,
  NotaSyncProviders,
  NotaSyncQuota,
  NotaSyncRemoteWorkspace,
  NotaSyncStatus,
  NotaSyncUser,
  StoredNotaSyncVault,
} from '../types';
import {
  generatePairingKeys,
  openPairingKey,
  type PairingApproval,
  pairingQr,
  sealPairingKey,
} from './pairing';

const SERVER_URL_STORAGE_KEY = 'nota-sync-server-url:v1';
const WEB_SESSION_STORAGE_KEY = 'nota-sync-web-session:v1';
const AUTH_CODE_STORAGE_KEY = 'nota-google-auth-code';
const MOBILE_REDIRECT_URI = 'nota://auth/callback';

type OAuthProvider = 'Google' | 'Apple';

interface ElectronNotaSyncApi {
  beginLoopbackFlow(): Promise<{ flowId: string; redirectUri: string }>;
  cancelLoopbackFlow(flowId: string): Promise<unknown>;
  clearVault(): Promise<void>;
  getVault(): Promise<StoredNotaSyncVault | null>;
  pollLoopbackFlow(
    flowId: string
  ): Promise<{ code?: string; error?: string } | null>;
  setVault(vault: StoredNotaSyncVault): Promise<StoredNotaSyncVault>;
}

interface AuthResponsePayload {
  accessToken: string;
  expiresAt: string;
  user: NotaSyncUser;
}

interface AuthCallbackResult {
  code?: string;
  error?: string;
  flowId?: string;
}

function defaultServerUrl(): string {
  try {
    const saved =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(SERVER_URL_STORAGE_KEY)
        : null;
    if (saved) {
      return normalizeServerUrl(saved);
    }
  } catch {
    // ignore storage errors in restricted environments
  }
  const configured =
    BUILD_CONFIG.notaSyncServerUrl || 'https://api.thenota.app';
  return normalizeServerUrl(configured);
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Sync server URL cannot be empty.');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Sync server URL must use http:// or https://.');
  }
  if (
    parsed.protocol === 'http:' &&
    parsed.hostname !== '127.0.0.1' &&
    parsed.hostname !== 'localhost'
  ) {
    throw new Error('Remote sync servers must use https://.');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

function randomBase64Url(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  let binary = '';
  for (const b of hash) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// Keep the login credential separate from the password used for local key wrapping.
async function deriveClientAuthPassword(
  email: string,
  password: string
): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(`nota:account-auth:v1|${normalizedEmail}`),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `v1.${bytesToBase64(new Uint8Array(bits))}`;
}

// Random, per-installation identifier for sign-in alerts. Never used for authentication.
function installationId(serverUrl: string): string | undefined {
  try {
    const key = 'nota-sync-installation:v1:' + new URL(serverUrl).origin;
    const existing = localStorage.getItem(key);
    if (
      existing &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        existing
      )
    )
      return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return undefined;
  }
}

function defaultDeviceName(): string {
  if (BUILD_CONFIG.isElectron) return 'Nota Desktop';
  if (BUILD_CONFIG.isIOS) return 'Nota iOS';
  if (BUILD_CONFIG.isAndroid) return 'Nota Android';
  return 'Nota Web';
}

function zeroBytes(buf: Uint8Array | null | undefined) {
  if (buf) buf.fill(0);
}

function parseCallbackResult(
  raw: unknown,
  expectedFlowId: string
): AuthCallbackResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data['type'] !== 'google-auth-callback') return null;
  if (data['flowId'] !== expectedFlowId) return null;
  const code = typeof data['code'] === 'string' ? data['code'] : undefined;
  const error = typeof data['error'] === 'string' ? data['error'] : undefined;
  if (!code && !error) return null;
  return { code, error, flowId: expectedFlowId };
}

class SyncConflictError extends Error {}
export class FirstWorkspaceExistsError extends Error {}

function desktopAppleSignInFailure(
  error?: string
): 'cancelled' | 'privacy-policy-required' {
  switch (error?.toLowerCase()) {
    case 'access_denied':
      return 'cancelled';
    case 'privacy_policy_required':
      return 'privacy-policy-required';
    default:
      throw new Error('Could not verify your Apple sign-in. Please try again.');
  }
}

export class NotaSyncService extends Service {
  readonly status$ = new LiveData<NotaSyncStatus>('signed-out');
  readonly pendingDesktopAppleSignIn$ = new LiveData<{
    cancel: () => void;
  } | null>(null);
  readonly user$ = new LiveData<NotaSyncUser | null>(null);
  readonly serverUrl$ = new LiveData<string>(defaultServerUrl());
  readonly providers$ = new LiveData<NotaSyncProviders | null>(null);
  readonly pairingAvailable$ = new LiveData(false);
  readonly quota$ = new LiveData<NotaSyncQuota | null>(null);
  readonly remoteWorkspaces$ = new LiveData<NotaSyncRemoteWorkspace[]>([]);
  readonly error$ = new LiveData<string | null>(null);
  readonly accountUnlockEnabled$ = new LiveData(false);
  readonly canEnableAccountUnlock$ = LiveData.computed(
    get =>
      get(this.status$) === 'unlocked' &&
      get(this.providers$)?.accountUnlock === true &&
      !get(this.accountUnlockEnabled$)
  );
  // Only explicit recovery key rotation exposes a printable code.
  readonly pendingRecoveryKey$ = new LiveData<string | null>(null);
  readonly keyVersion$ = new LiveData<number>(0);

  // A restored session can discover notes after the local home screen opens.
  readonly pendingWorkspaceOpen$ = new LiveData(false);
  readonly ready: Promise<void>;

  private accessToken: string | null = null;
  private quotaRequest?: Promise<NotaSyncQuota | null>;
  private expiresAt: string | null = null;
  private masterKey: Uint8Array | null = null;
  private masterKeyEnvelope: NotaSyncMasterKeyEnvelope | null = null;
  private readonly workspaceKeys = new Map<string, Uint8Array>();
  private pairingAbort: AbortController | null = null;
  private pairingTimer?: ReturnType<typeof setTimeout>;
  private pairing: {
    requestId: string;
    receiverPublicKey: string;
    privateKey: CryptoKey;
    deadline: number;
  } | null = null;
  private manuallyLocked = false;
  private approvalPauses = 0;
  private activeOAuthAbort: AbortController | null = null;

  constructor(
    private readonly urlService: UrlService,
    private readonly nativeApple?: NativeAppleSignIn
  ) {
    super();
    this.ready = this.initialize().catch(err => {
      console.warn('[NotaSync] Initialization failed:', err);
    });
  }

  private getElectronApi(): ElectronNotaSyncApi | null {
    if (!BUILD_CONFIG.isElectron) {
      return null;
    }
    return (
      (
        globalThis as {
          __apis?: { notaSync?: ElectronNotaSyncApi };
        }
      ).__apis?.notaSync ?? null
    );
  }

  private bumpKeyVersion() {
    this.keyVersion$.next(this.keyVersion$.value + 1);
  }

  private clearInMemoryKeys() {
    this.cancelPairing();
    this.pendingRecoveryKey$.next(null);
    zeroBytes(this.masterKey);
    this.masterKey = null;
    for (const key of this.workspaceKeys.values()) {
      zeroBytes(key);
    }
    this.workspaceKeys.clear();
  }

  private async loadStoredVault(): Promise<StoredNotaSyncVault | null> {
    const electronApi = this.getElectronApi();
    if (electronApi) {
      return (await electronApi.getVault()) ?? null;
    }
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(WEB_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredNotaSyncVault>;
      if (
        !parsed.serverUrl ||
        !parsed.accessToken ||
        !parsed.expiresAt ||
        !parsed.user?.id ||
        !parsed.user?.email
      ) {
        return null;
      }
      return {
        serverUrl: normalizeServerUrl(parsed.serverUrl),
        accessToken: parsed.accessToken,
        expiresAt: parsed.expiresAt,
        user: parsed.user,
        // Web never persists raw AMK to localStorage; user unlocks per session.
        amkBase64: null,
      };
    } catch {
      return null;
    }
  }

  private async persistVault(includeAmk: boolean): Promise<void> {
    const user = this.user$.value;
    if (!this.accessToken || !this.expiresAt || !user) return;
    const vault: StoredNotaSyncVault = {
      serverUrl: this.serverUrl$.value,
      accessToken: this.accessToken,
      expiresAt: this.expiresAt,
      user,
      amkBase64:
        includeAmk && this.masterKey ? bytesToBase64(this.masterKey) : null,
    };
    const electronApi = this.getElectronApi();
    if (electronApi) {
      const saved = await electronApi.setVault(vault);
      if (!saved) {
        console.warn(
          '[NotaSync] OS-encrypted vault storage was unavailable; session will stay in memory for this launch.'
        );
      }
      return;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        // Never persist raw AMK into Web localStorage.
        const webSafeVault: StoredNotaSyncVault = { ...vault, amkBase64: null };
        localStorage.setItem(
          WEB_SESSION_STORAGE_KEY,
          JSON.stringify(webSafeVault)
        );
      }
    } catch {
      // ignore quota/private-mode storage failures
    }
  }

  private async clearStoredVault(): Promise<void> {
    const electronApi = this.getElectronApi();
    if (electronApi) {
      await electronApi.clearVault();
      return;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(WEB_SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {},
    options: {
      requireAuth?: boolean;
      allowNotFound?: boolean;
      preferErrorCode?: boolean;
    } = {}
  ): Promise<T | null> {
    const url = `${this.serverUrl$.value}${path}`;
    const headers = new Headers(init.headers);
    const session = this.accessToken;
    const checkSession = () => {
      init.signal?.throwIfAborted();
      if (options.requireAuth !== false && session !== this.accessToken) {
        throw new DOMException('The signed-in account changed.', 'AbortError');
      }
    };
    if (options.requireAuth !== false) {
      if (!this.accessToken) {
        throw new Error('Sign in to Nota Sync first.');
      }
      headers.set('Authorization', `Bearer ${this.accessToken}`);
    }
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(url, { ...init, headers });
    checkSession();
    if (res.status === 404 && options.allowNotFound) {
      return null;
    }
    if (res.status === 401 && options.requireAuth !== false) {
      await this.handleUnauthorized();
      throw new Error('Your Nota Sync session expired. Please sign in again.');
    }
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      checkSession();
      let message = raw || res.statusText || `HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(raw) as { code?: unknown; error?: unknown };
        if (options.preferErrorCode && typeof parsed.code === 'string') {
          message = parsed.code;
        } else if (typeof parsed.error === 'string' && parsed.error) {
          message = parsed.error;
        }
      } catch {
        // non-JSON body
      }
      if (res.status === 409) throw new SyncConflictError(message);
      throw new Error(message);
    }
    if (res.status === 204) {
      return null;
    }
    const data = (await res.json()) as T;
    checkSession();
    return data;
  }

  async initialize(): Promise<void> {
    const stored = await this.loadStoredVault();
    if (this.status$.value !== 'signed-out' || this.accessToken) return;
    if (!stored) {
      // Do not block local-first startup on a remote network request when signed out.
      void this.refreshProviders().catch(() => undefined);
      return;
    }

    this.serverUrl$.next(normalizeServerUrl(stored.serverUrl));
    this.refreshProviders().catch(() => undefined);
    this.accessToken = stored.accessToken;
    this.expiresAt = stored.expiresAt;
    this.user$.next(stored.user);

    if (stored.amkBase64) {
      try {
        const decoded = base64ToBytes(stored.amkBase64);
        if (decoded.byteLength === 32) {
          this.masterKey = decoded;
        }
      } catch {
        this.masterKey = null;
      }
    }

    try {
      const me = await this.requestJson<{ user: NotaSyncUser }>('/v1/auth/me');
      if (me?.user) {
        this.user$.next(me.user);
      }
      await this.syncAccountState();
      if (this.accessToken === stored.accessToken && this.masterKey) {
        this.pendingWorkspaceOpen$.next(true);
      }
    } catch (error) {
      // If offline (network failure), keep cached session & unlocked state so local editing continues smoothly.
      if (this.accessToken === stored.accessToken) {
        this.status$.next(
          this.masterKey
            ? 'unlocked'
            : this.masterKeyEnvelope
              ? 'signed-in-locked'
              : 'signed-in-needs-setup'
        );
        this.bumpKeyVersion();
      } else if (!this.accessToken) {
        this.error$.next(
          error instanceof Error
            ? error.message
            : 'Unable to reach sync server.'
        );
      }
    }
  }

  setServerUrl(rawUrl: string): string {
    const normalized = normalizeServerUrl(rawUrl);
    if (normalized !== this.serverUrl$.value) {
      if (this.activeOAuthAbort) {
        this.activeOAuthAbort.abort();
        if (!this.accessToken) this.status$.next('signed-out');
      }
      this.cancelPairing();
      this.providers$.next(null);
      this.pairingAvailable$.next(false);
    }
    this.serverUrl$.next(normalized);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      }
    } catch {
      // ignore
    }
    void this.refreshProviders().catch(() => undefined);
    return normalized;
  }

  async refreshProviders(): Promise<NotaSyncProviders | null> {
    const serverUrl = this.serverUrl$.value;
    try {
      const providers = await this.requestJson<
        NotaSyncProviders & { pairing?: boolean }
      >('/v1/auth/providers', {}, { requireAuth: false });
      if (serverUrl !== this.serverUrl$.value) return null;
      this.pairingAvailable$.next(
        providers?.pairing === true && !!globalThis.crypto?.subtle
      );
      this.providers$.next(providers);
      return providers;
    } catch {
      if (serverUrl !== this.serverUrl$.value) return null;
      this.pairingAvailable$.next(false);
      this.providers$.next(null);
      return null;
    }
  }

  private async applyAuthSession(
    payload: AuthResponsePayload,
    password?: string
  ): Promise<void> {
    this.error$.next(null);
    this.clearInMemoryKeys();
    this.masterKeyEnvelope = null;
    this.accountUnlockEnabled$.next(false);
    this.quotaRequest = undefined;
    this.quota$.next(null);
    this.pendingWorkspaceOpen$.next(false);
    this.remoteWorkspaces$.next([]);
    this.manuallyLocked = false;
    this.accessToken = payload.accessToken;
    this.expiresAt = payload.expiresAt;
    this.user$.next(payload.user);
    try {
      await this.persistVault(false);
      if (this.accessToken !== payload.accessToken) return;
      await this.syncAccountState({ password, setup: true });
    } catch (error) {
      if (this.accessToken === payload.accessToken) {
        this.status$.next(
          this.masterKeyEnvelope ? 'signed-in-locked' : 'signed-in-needs-setup'
        );
      }
      throw error;
    }
  }

  async registerWithEmail(input: {
    privacyPolicyAccepted: boolean;
    email: string;
    password: string;
    displayName?: string;
    verificationCode?: string;
  }): Promise<{ verificationRequired: boolean }> {
    this.error$.next(null);
    if (!input.privacyPolicyAccepted) {
      throw new Error('Accept the Privacy Policy to create your account.');
    }
    if (input.password.length < 10) {
      const msg = 'Password must be at least 10 characters.';
      this.error$.next(msg);
      throw new Error(msg);
    }
    this.activeOAuthAbort?.abort();
    this.status$.next('connecting');
    try {
      const authPassword = await deriveClientAuthPassword(
        input.email,
        input.password
      );
      const payload = await this.requestJson<
        AuthResponsePayload | { verificationRequired: true }
      >(
        '/v1/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            email: input.email.trim(),
            password: authPassword,
            supportsShortCode: true,
            verificationCode: input.verificationCode,
            privacyPolicyAccepted: input.privacyPolicyAccepted,
            ...(input.displayName?.trim()
              ? { displayName: input.displayName.trim() }
              : {}),
            deviceName: defaultDeviceName(),
            installationId: installationId(this.serverUrl$.value),
          }),
        },
        { requireAuth: false }
      );
      if (!payload) throw new Error('Empty registration response.');
      if ('verificationRequired' in payload) {
        this.status$.next('signed-out');
        return payload;
      }
      await this.applyAuthSession(payload, input.password);
      return { verificationRequired: false };
    } catch (error) {
      if (!this.accessToken) {
        this.status$.next('signed-out');
      }
      this.error$.next(
        error instanceof Error ? error.message : 'Registration failed.'
      );
      throw error;
    }
  }

  async requestFirstPasswordCode(): Promise<void> {
    await this.requestJson('/v1/account/password-code', {
      method: 'POST',
      body: '{}',
    });
  }

  async requestPasswordReset(email: string): Promise<void> {
    this.error$.next(null);
    await this.requestJson(
      '/v1/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      },
      { requireAuth: false }
    );
  }

  async resetPassword(
    email: string,
    code: string,
    password: string
  ): Promise<void> {
    this.error$.next(null);
    if (password.length < 10) {
      throw new Error('Password must be at least 10 characters.');
    }
    // Email proves account ownership only. Never alter the encryption envelopes here.
    const credential = await deriveClientAuthPassword(email, password);
    await this.requestJson(
      '/v1/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          code,
          password: credential,
        }),
      },
      { requireAuth: false }
    );
  }

  async requestDeletionCode(): Promise<void> {
    await this.requestJson('/v1/account/delete-code', {
      method: 'POST',
      body: '{}',
    });
  }

  async deleteAccount(code: string): Promise<void> {
    await this.requestJson('/v1/account', {
      method: 'DELETE',
      body: JSON.stringify({ code }),
    });
    await this.resetSignedOutState();
  }

  async loginWithEmail(input: {
    email: string;
    password: string;
  }): Promise<void> {
    this.activeOAuthAbort?.abort();
    this.error$.next(null);
    this.status$.next('connecting');
    try {
      const authPassword = await deriveClientAuthPassword(
        input.email,
        input.password
      );
      const payload = await this.requestJson<AuthResponsePayload>(
        '/v1/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: input.email.trim(),
            password: authPassword,
            deviceName: defaultDeviceName(),
            installationId: installationId(this.serverUrl$.value),
          }),
        },
        { requireAuth: false }
      );
      if (!payload) throw new Error('Empty sign-in response.');
      await this.applyAuthSession(payload, input.password);
    } catch (error) {
      if (!this.accessToken) this.status$.next('signed-out');
      this.error$.next(
        error instanceof Error ? error.message : 'Sign-in failed.'
      );
      throw error;
    }
  }

  private mobileCallback?: {
    flowId: string;
    finish: (result: AuthCallbackResult) => void;
  };

  handleMobileCallback(rawUrl: string): boolean {
    const pending = this.mobileCallback;
    if (!pending || !URL.canParse(rawUrl)) return false;
    const url = new URL(rawUrl);
    const query = url.searchParams;
    if (
      url.protocol !== 'nota:' ||
      url.host !== 'auth' ||
      url.pathname !== '/callback' ||
      url.username ||
      url.password ||
      url.hash ||
      query.getAll('state').length !== 1 ||
      query.get('state') !== pending.flowId ||
      query.has('broker_code')
    )
      return false;
    const code = query.get('code') || undefined;
    const error = query.get('error') || undefined;
    if (!code && !error) return false;
    pending.finish({ flowId: pending.flowId, code, error });
    return true;
  }

  signInWithGoogle(privacyPolicyAccepted = false) {
    return this.signInWithOAuth('Google', privacyPolicyAccepted);
  }

  async signInWithApple(privacyPolicyAccepted = false) {
    if (!canSignInWithApple(this.providers$.value)) {
      throw new Error('Sign in with Apple is unavailable.');
    }
    return this.signInWithOAuth('Apple', privacyPolicyAccepted);
  }

  private async signInWithOAuth(
    provider: OAuthProvider,
    privacyPolicyAccepted: boolean
  ): Promise<void | 'privacy-policy-required' | 'cancelled'> {
    this.error$.next(null);
    this.activeOAuthAbort?.abort();
    const controller = new AbortController();
    this.activeOAuthAbort = controller;
    this.status$.next('connecting');

    const { signal } = controller;
    try {
      const result =
        provider === 'Apple' && BUILD_CONFIG.isIOS
          ? await this.nativeAppleSignIn(privacyPolicyAccepted, signal)
          : await this.browserSignIn(provider, privacyPolicyAccepted, signal);
      signal.throwIfAborted();
      if (typeof result === 'string') {
        this.status$.next('signed-out');
        return result;
      }
      if (!result) throw new Error('Empty auth exchange response.');
      await this.applyAuthSession(result);
      signal.throwIfAborted();
    } catch (error) {
      signal.throwIfAborted();
      if (!this.accessToken) this.status$.next('signed-out');
      this.error$.next(
        error instanceof Error ? error.message : `${provider} sign-in failed.`
      );
      throw error;
    } finally {
      if (this.activeOAuthAbort === controller) {
        this.activeOAuthAbort = null;
      }
    }
  }

  private async nativeAppleSignIn(
    privacyPolicyAccepted: boolean,
    signal: AbortSignal
  ): Promise<AuthResponsePayload | 'cancelled' | null> {
    if (!this.nativeApple)
      throw new Error('Sign in with Apple is unavailable.');
    const challenge = await this.requestJson<{ nonce: string }>(
      '/v1/auth/apple/challenge',
      { method: 'POST', body: '{}', signal },
      { requireAuth: false }
    );
    signal.throwIfAborted();
    const nonce = challenge?.nonce;
    if (typeof nonce !== 'string' || !nonce.trim()) {
      throw new Error('Unable to start Apple sign-in. Please try again.');
    }

    let code: string;
    try {
      ({ code } = await this.nativeApple.signInWithApple({ nonce }));
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'CANCELED'
      ) {
        return 'cancelled';
      }
      throw error;
    }
    signal.throwIfAborted();
    if (typeof code !== 'string' || !code.trim()) {
      throw new Error('No Apple authorization code received.');
    }
    return this.requestJson<AuthResponsePayload>(
      '/v1/auth/apple',
      {
        method: 'POST',
        signal,
        body: JSON.stringify({
          code,
          nonce,
          privacyPolicyAccepted,
          deviceName: defaultDeviceName(),
          installationId: installationId(this.serverUrl$.value),
        }),
      },
      { requireAuth: false }
    );
  }

  private async browserSignIn(
    provider: OAuthProvider,
    privacyPolicyAccepted: boolean,
    signal: AbortSignal
  ): Promise<
    AuthResponsePayload | 'privacy-policy-required' | 'cancelled' | null
  > {
    const electronApi = this.getElectronApi();
    if (provider === 'Apple' && !electronApi) {
      throw new Error('Unable to start desktop sign-in. Please try again.');
    }
    let flowId = '';
    let redirectUri = '';
    let registeredLoopback = false;

    try {
      if (electronApi) {
        const flow = await electronApi.beginLoopbackFlow();
        if (!flow?.flowId || !flow?.redirectUri) {
          throw new Error(
            'Unable to start desktop sign-in listener on port 41013. Please try again.'
          );
        }
        flowId = flow.flowId;
        redirectUri = flow.redirectUri;
        registeredLoopback = true;
      } else {
        flowId = randomBase64Url(32);
        redirectUri =
          BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
            ? MOBILE_REDIRECT_URI
            : `${window.location.origin}/auth/callback`;
      }

      const codeVerifier = randomBase64Url(32);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      signal.throwIfAborted();
      const startUrl = new URL(
        `/v1/auth/${provider.toLowerCase()}/start`,
        this.serverUrl$.value
      );
      startUrl.searchParams.set('redirect_uri', redirectUri);
      startUrl.searchParams.set('code_challenge', codeChallenge);
      startUrl.searchParams.set('state', flowId);
      startUrl.searchParams.set('device_name', defaultDeviceName());
      if (privacyPolicyAccepted) {
        startUrl.searchParams.set('privacy_policy_accepted', 'true');
      }

      try {
        localStorage.removeItem(AUTH_CODE_STORAGE_KEY);
      } catch {
        // ignore
      }

      const callback = await this.waitForOAuthCallback({
        provider,
        startUrl: startUrl.toString(),
        flowId,
        registeredLoopback,
        signal,
      });
      signal.throwIfAborted();
      if (callback.error || !callback.code) {
        if (provider === 'Apple')
          return desktopAppleSignInFailure(callback.error);
        if (callback.error === 'privacy_policy_required') {
          return 'privacy-policy-required';
        }
        throw new Error(
          callback.error
            ? `${provider} sign-in failed: ${callback.error}`
            : 'No authorization code received.'
        );
      }

      return await this.requestJson<AuthResponsePayload>(
        '/v1/auth/exchange',
        {
          method: 'POST',
          signal,
          body: JSON.stringify({
            code: callback.code,
            codeVerifier,
            redirectUri,
            deviceName: defaultDeviceName(),
            installationId: installationId(this.serverUrl$.value),
          }),
        },
        { requireAuth: false, preferErrorCode: provider === 'Apple' }
      ).catch((error: unknown) => {
        if (provider !== 'Apple') throw error;
        signal.throwIfAborted();
        return desktopAppleSignInFailure(
          error instanceof Error ? error.message : undefined
        );
      });
    } finally {
      if (registeredLoopback && flowId && electronApi) {
        await electronApi.cancelLoopbackFlow(flowId).catch(() => undefined);
      }
    }
  }

  private waitForOAuthCallback(input: {
    provider: OAuthProvider;
    startUrl: string;
    flowId: string;
    registeredLoopback: boolean;
    signal: AbortSignal;
  }): Promise<AuthCallbackResult> {
    const electronApi = this.getElectronApi();
    return new Promise((resolve, reject) => {
      let settled = false;
      let polling = false;

      const finish = (result?: AuthCallbackResult, err?: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) reject(err);
        else if (result) resolve(result);
        else reject(new Error(`${input.provider} sign-in cancelled.`));
      };

      const timeout = setTimeout(
        () =>
          finish(undefined, new Error(`${input.provider} sign-in timed out.`)),
        5 * 60 * 1000
      );

      const onAbort = () =>
        finish(undefined, new DOMException('Sign-in cancelled', 'AbortError'));

      const onMessage = (event: MessageEvent) => {
        if (
          typeof window !== 'undefined' &&
          event.origin !== window.location.origin
        ) {
          return;
        }
        const parsed = parseCallbackResult(event.data, input.flowId);
        if (parsed) finish(parsed);
      };

      const storagePoll =
        input.registeredLoopback || typeof localStorage === 'undefined'
          ? null
          : setInterval(() => {
              try {
                const raw = localStorage.getItem(AUTH_CODE_STORAGE_KEY);
                if (!raw) return;
                const parsed = parseCallbackResult(
                  JSON.parse(raw),
                  input.flowId
                );
                if (parsed) {
                  localStorage.removeItem(AUTH_CODE_STORAGE_KEY);
                  finish(parsed);
                }
              } catch {
                // ignore malformed storage
              }
            }, 400);

      const loopbackPoll =
        input.registeredLoopback && electronApi
          ? setInterval(() => {
              if (polling) return;
              polling = true;
              void electronApi
                .pollLoopbackFlow(input.flowId)
                .then(result => {
                  if (result) finish({ ...result, flowId: input.flowId });
                })
                .catch(() => undefined)
                .finally(() => {
                  polling = false;
                });
            }, 400)
          : null;

      const cleanup = () => {
        if (input.provider === 'Apple')
          this.pendingDesktopAppleSignIn$.next(null);
        if (this.mobileCallback?.flowId === input.flowId)
          this.mobileCallback = undefined;
        clearTimeout(timeout);
        if (storagePoll) clearInterval(storagePoll);
        if (loopbackPoll) clearInterval(loopbackPoll);
        input.signal.removeEventListener('abort', onAbort);
        if (!input.registeredLoopback && typeof window !== 'undefined') {
          window.removeEventListener('message', onMessage);
        }
      };

      if (BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid) {
        this.mobileCallback = { flowId: input.flowId, finish };
      }
      input.signal.addEventListener('abort', onAbort, { once: true });
      if (!input.registeredLoopback && typeof window !== 'undefined') {
        window.addEventListener('message', onMessage);
      }
      if (input.signal.aborted) return onAbort();

      if (input.provider === 'Apple' && input.registeredLoopback) {
        this.pendingDesktopAppleSignIn$.next({
          cancel: () => finish({ error: 'access_denied' }),
        });
      }

      // Register the callback before the browser can return a result.
      this.urlService
        .openAuth(
          input.startUrl,
          `nota-sync-${input.provider.toLowerCase()}-oauth`,
          'width=520,height=640,scrollbars=yes,resizable=yes'
        )
        .catch(error => finish(undefined, error));
    });
  }

  pauseApprovalChecks() {
    this.approvalPauses++;
    return () => {
      this.approvalPauses--;
    };
  }

  async hasAccountUnlock(signal?: AbortSignal): Promise<boolean> {
    const envelope = await this.requestJson<NotaSyncMasterKeyEnvelope>(
      '/v1/keys/master',
      { cache: 'no-store', signal },
      { allowNotFound: true }
    );
    return !!envelope?.recoveryEnvelope.account;
  }

  async retryAccountSync(): Promise<void> {
    if (!this.accessToken || this.masterKey) return;
    this.error$.next(null);
    await this.syncAccountState({
      setup: this.status$.value === 'signed-in-needs-setup',
    });
  }

  private async syncAccountState({
    password,
    setup = false,
  }: {
    password?: string;
    setup?: boolean;
  } = {}): Promise<void> {
    const session = this.accessToken;
    // Storage usage is informational. Opening notes must not wait for it.
    this.refreshQuota().catch(() => undefined);
    const [envelope, workspaces] = await Promise.all([
      this.requestJson<NotaSyncMasterKeyEnvelope>(
        '/v1/keys/master',
        {},
        { allowNotFound: true }
      ),
      this.refreshRemoteWorkspaces(),
    ]);

    if (!session || session !== this.accessToken) return;
    this.masterKeyEnvelope = envelope;
    this.accountUnlockEnabled$.next(!!envelope?.recoveryEnvelope.account);

    if (!envelope) {
      if (workspaces.length && setup && !this.masterKey) {
        // A different device may have finished setup between the two reads.
        return this.syncAccountState({ password });
      }
      if (workspaces.length || this.masterKey) {
        throw new Error('Existing sync keys could not be loaded. Try again.');
      }
      if (setup) {
        try {
          await this.setupEncryption(password);
        } catch (error) {
          if (
            !(error instanceof SyncConflictError) ||
            session !== this.accessToken
          )
            throw error;
          // Another device won the version-zero insert. Use its key once.
          return this.syncAccountState({ password });
        }
      } else {
        this.status$.next('signed-in-needs-setup');
      }
      return;
    }

    if (!this.masterKey) {
      const key = await this.unlockAccountKey(envelope, password);
      if (session !== this.accessToken) {
        zeroBytes(key);
        return;
      }
      this.masterKey = key;
      if (key) {
        await this.unwrapAllWorkspaceKeys(workspaces);
        if (session !== this.accessToken || this.masterKey !== key) return;
        await this.persistVault(true).catch(() => {
          this.error$.next(
            'This device could not remember your key. Sign in again next time.'
          );
        });
      }
    }
    if (session !== this.accessToken) return;
    this.status$.next(this.masterKey ? 'unlocked' : 'signed-in-locked');
    this.bumpKeyVersion();
  }

  private async unlockAccountKey(
    envelope: NotaSyncMasterKeyEnvelope,
    password?: string
  ) {
    if (password && envelope.passphraseEnvelope.kind === 'passphrase') {
      // Older vaults may use a separate passphrase or a pre-reset password.
      const key = await unwrapMasterKeyWithPassphrase(
        envelope.passphraseEnvelope,
        password
      ).catch(() => null);
      if (key) return key;
    }
    const account = envelope.recoveryEnvelope.account;
    if (!account) return null;
    const wrappingKey = await this.getAccountWrappingKey();
    try {
      return await unwrapMasterKeyWithRecoveryKey(account, wrappingKey);
    } finally {
      zeroBytes(wrappingKey);
    }
  }

  private async unwrapAllWorkspaceKeys(
    workspaces: NotaSyncRemoteWorkspace[]
  ): Promise<void> {
    const amk = this.masterKey;
    const user = this.user$.value;
    if (!amk || !user) return;
    for (const ws of workspaces) {
      try {
        const wk = await unwrapWorkspaceKey(ws.wrappedWorkspaceKey, amk, {
          accountId: user.id,
          workspaceId: ws.id,
        });
        if (amk !== this.masterKey) {
          zeroBytes(wk);
          return;
        }
        this.workspaceKeys.set(ws.id, wk);
      } catch (error) {
        console.error(
          `[NotaSync] Failed to unwrap workspace key for ${ws.id}:`,
          error
        );
      }
    }
  }

  async confirmRecoveryKey(): Promise<void> {
    this.pendingRecoveryKey$.next(null);
  }

  private async getAccountWrappingKey(): Promise<Uint8Array> {
    const session = this.accessToken;
    const response = await this.requestJson<{
      accountId: string;
      wrappingKey: string;
    }>('/v1/keys/account', { cache: 'no-store' });
    if (
      !response ||
      session !== this.accessToken ||
      response.accountId !== this.user$.value?.id
    ) {
      throw new Error(
        'Could not verify the Nota account for sync. Sign in again.'
      );
    }
    return base64ToBytes(response.wrappingKey);
  }

  private async wrapForAccount(masterKey: Uint8Array) {
    const wrappingKey = await this.getAccountWrappingKey();
    try {
      return await wrapMasterKeyWithRecoveryKey(masterKey, wrappingKey);
    } finally {
      zeroBytes(wrappingKey);
    }
  }

  // Existing private vaults only gain an account wrapper by explicit choice.
  async enableAccountUnlock(): Promise<void> {
    const current = this.masterKeyEnvelope;
    const masterKey = this.masterKey;
    if (!current || !masterKey || !this.canEnableAccountUnlock$.value) {
      throw new Error('Unlock your notes before enabling account unlock.');
    }
    const account = await this.wrapForAccount(masterKey);
    if (masterKey !== this.masterKey || current !== this.masterKeyEnvelope)
      return;
    const saved = await this.requestJson<NotaSyncMasterKeyEnvelope>(
      '/v1/keys/master',
      {
        method: 'PUT',
        body: JSON.stringify({
          expectedVersion: current.version,
          passphraseEnvelope: current.passphraseEnvelope,
          recoveryEnvelope: { ...current.recoveryEnvelope, account },
        }),
      }
    );
    if (!saved?.recoveryEnvelope.account)
      throw new Error('Could not enable account unlock.');
    if (masterKey !== this.masterKey) return;
    this.masterKeyEnvelope = saved;
    this.accountUnlockEnabled$.next(true);
  }

  private async setupEncryption(password?: string): Promise<void> {
    const session = this.accessToken;
    if (
      !session ||
      this.masterKeyEnvelope ||
      this.remoteWorkspaces$.value.length
    ) {
      throw new Error('Cannot replace encryption for an existing workspace.');
    }
    const amk = generateMasterKey();
    try {
      // Both login methods need a portable key, including after password reset.
      const account = await this.wrapForAccount(amk);
      const passphraseEnvelope = password
        ? await wrapMasterKeyWithPassphrase(amk, password)
        : { kind: 'none' };
      if (session !== this.accessToken) return;
      const saved = await this.requestJson<NotaSyncMasterKeyEnvelope>(
        '/v1/keys/master',
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: 0,
            passphraseEnvelope,
            recoveryEnvelope: { kind: 'none', account },
          }),
        }
      );
      if (session !== this.accessToken) return;
      if (!saved?.recoveryEnvelope.account) {
        throw new Error('Failed to store the account sync key.');
      }
      this.masterKeyEnvelope = saved;
      this.accountUnlockEnabled$.next(!!saved.recoveryEnvelope.account);
      this.masterKey = amk;
      await this.persistVault(true).catch(() => {
        this.error$.next(
          'This device could not remember your key. Sign in again next time.'
        );
      });
      if (session !== this.accessToken) return;
      this.status$.next('unlocked');
      this.bumpKeyVersion();
    } finally {
      if (this.masterKey !== amk) zeroBytes(amk);
    }
  }

  unlockWithPassphrase(passphrase: string): Promise<void> {
    return this.unlockManually(async ({ passphraseEnvelope }) => {
      try {
        if (passphraseEnvelope.kind !== 'passphrase') {
          throw new Error('No passphrase configured.');
        }
        return await unwrapMasterKeyWithPassphrase(
          passphraseEnvelope,
          passphrase
        );
      } catch {
        throw new Error('Incorrect sync passphrase.');
      }
    });
  }

  unlockWithRecoveryKey(recoveryKeyText: string): Promise<void> {
    return this.unlockManually(async ({ recoveryEnvelope }) => {
      const rawRecovery = await parseRecoveryKey(recoveryKeyText);
      try {
        if (recoveryEnvelope.kind !== 'recovery') {
          throw new Error('No recovery key configured.');
        }
        return await unwrapMasterKeyWithRecoveryKey(
          recoveryEnvelope,
          rawRecovery
        );
      } catch {
        throw new Error('Recovery key did not match this account.');
      } finally {
        zeroBytes(rawRecovery);
      }
    });
  }

  private async unlockManually(
    unwrap: (envelope: NotaSyncMasterKeyEnvelope) => Promise<Uint8Array>
  ): Promise<void> {
    const session = this.accessToken;
    if (!session) throw new Error('Sign in to Nota Sync first.');
    const checkSession = () => {
      if (session !== this.accessToken) {
        throw new DOMException('The signed-in account changed.', 'AbortError');
      }
    };
    this.error$.next(null);
    const envelope =
      this.masterKeyEnvelope ??
      (await this.requestJson<NotaSyncMasterKeyEnvelope>(
        '/v1/keys/master',
        {},
        { allowNotFound: true }
      ));
    checkSession();
    if (!envelope) {
      this.status$.next('signed-in-needs-setup');
      throw new Error('Sync encryption is not set up on this account yet.');
    }
    this.masterKeyEnvelope = envelope;

    let amk: Uint8Array;
    try {
      amk = await unwrap(envelope);
    } catch (error) {
      checkSession();
      const message =
        error instanceof Error ? error.message : 'Invalid recovery key format.';
      this.error$.next(message);
      throw new Error(message);
    }

    try {
      checkSession();
      this.clearInMemoryKeys();
      this.masterKey = amk;
      // Refresh also unwraps the workspace keys for the current master key.
      await this.refreshRemoteWorkspaces();
      checkSession();
      if (this.masterKey !== amk) return;
      await this.persistVault(true);
      checkSession();
      if (this.masterKey !== amk) return;
      this.status$.next('unlocked');
      this.bumpKeyVersion();
    } finally {
      if (this.masterKey !== amk) zeroBytes(amk);
    }
  }

  cancelPairing(): void {
    clearTimeout(this.pairingTimer);
    this.pairing = null;
    this.pairingAbort?.abort();
    this.pairingAbort = null;
  }

  async startPairing(): Promise<{ qrText: string; expiresAt: string }> {
    this.cancelPairing();
    if (
      !this.pairingAvailable$.value ||
      !this.accessToken ||
      !this.user$.value ||
      this.status$.value !== 'signed-in-locked' ||
      !this.remoteWorkspaces$.value.length
    ) {
      throw new Error(
        'Sign in to an account with a synced workspace to pair a device.'
      );
    }
    const controller = new AbortController();
    this.pairingAbort = controller;
    const { signal } = controller;
    const { publicKey, privateKey } = await generatePairingKeys();
    signal.throwIfAborted();
    const result = await this.requestJson<{
      requestId: string;
      expiresAt: string;
    }>('/v1/pairing/start', {
      method: 'POST',
      body: JSON.stringify({ publicKey }),
      signal,
    });
    signal.throwIfAborted();
    if (!result) throw new Error('Could not start pairing.');
    const { requestId, expiresAt } = result;
    const qrText = pairingQr({ requestId, receiverPublicKey: publicKey });
    const deadline = Math.min(Date.parse(expiresAt), Date.now() + 300_000);
    if (!(deadline > Date.now())) throw new Error('Pairing code expired.');
    this.pairing = {
      requestId,
      receiverPublicKey: publicKey,
      privateKey,
      deadline,
    };
    this.pairingTimer = setTimeout(
      () => this.cancelPairing(),
      deadline - Date.now()
    );
    return { qrText, expiresAt };
  }

  async approvePairing(qrText: string): Promise<void> {
    const user = this.user$.value;
    const masterKey = this.masterKey;
    if (
      !this.pairingAvailable$.value ||
      !this.accessToken ||
      !user ||
      !masterKey ||
      this.status$.value !== 'unlocked'
    ) {
      throw new Error('Unlock Nota on this device before approving pairing.');
    }
    this.cancelPairing();
    this.pairingAbort = new AbortController();
    const { signal } = this.pairingAbort;
    try {
      const payload = await sealPairingKey(qrText, user.id, masterKey);
      signal.throwIfAborted();
      await this.requestJson('/v1/pairing/approve', {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      });
      signal.throwIfAborted();
    } finally {
      if (!signal.aborted) this.cancelPairing();
    }
  }

  async claimPairing(): Promise<boolean> {
    const pairing = this.pairing;
    const signal = this.pairingAbort?.signal;
    const user = this.user$.value;
    if (
      !pairing ||
      !signal ||
      !user ||
      this.status$.value !== 'signed-in-locked' ||
      Date.now() >= pairing.deadline
    ) {
      throw new Error('Pairing code expired. Start again.');
    }
    const result = await this.requestJson<PairingApproval | { pending: true }>(
      '/v1/pairing/claim',
      {
        method: 'POST',
        body: JSON.stringify({ requestId: pairing.requestId }),
        signal,
      }
    );
    signal.throwIfAborted();
    if (!result) throw new Error('No pairing response.');
    if ('pending' in result) return false;

    // Authenticate against the existing encrypted workspace before installing
    // any key. A relay with the public QR data could otherwise invent a vault.
    const keys = new Map<string, Uint8Array>();
    let amk: Uint8Array | null = null;
    try {
      amk = await openPairingKey(pairing, result, user.id);
      const workspaces = this.remoteWorkspaces$.value;
      if (!workspaces.length) throw new Error('No synced workspace to verify.');
      for (const workspace of workspaces) {
        signal.throwIfAborted();
        const key = await unwrapWorkspaceKey(
          workspace.wrappedWorkspaceKey,
          amk,
          {
            accountId: user.id,
            workspaceId: workspace.id,
          }
        );
        keys.set(workspace.id, key);
      }
      signal.throwIfAborted();
      if (Date.now() >= pairing.deadline)
        throw new Error('Pairing code expired.');
      this.clearInMemoryKeys();
      this.masterKey = amk;
      amk = null;
      for (const [id, key] of keys) this.workspaceKeys.set(id, key);
      keys.clear();
      this.status$.next('unlocked');
      this.bumpKeyVersion();
      await this.persistVault(true);
      return true;
    } finally {
      zeroBytes(amk);
      for (const key of keys.values()) zeroBytes(key);
      if (this.pairing === pairing) this.cancelPairing();
    }
  }

  async changePassphrase(newPassphrase: string): Promise<void> {
    this.error$.next(null);
    if (!this.masterKey || !this.accessToken) {
      throw new Error(
        'Unlock your sync encryption before changing passphrase.'
      );
    }
    if (newPassphrase.length < 8) {
      throw new Error(
        'New sync passphrase must be at least 8 characters long.'
      );
    }
    const current =
      this.masterKeyEnvelope ??
      (await this.requestJson<NotaSyncMasterKeyEnvelope>('/v1/keys/master'));
    if (!current) {
      throw new Error('Master key envelope was not found on the server.');
    }
    const passphraseEnvelope = await wrapMasterKeyWithPassphrase(
      this.masterKey,
      newPassphrase
    );
    const saved = await this.requestJson<NotaSyncMasterKeyEnvelope>(
      '/v1/keys/master',
      {
        method: 'PUT',
        body: JSON.stringify({
          expectedVersion: current.version,
          passphraseEnvelope,
          recoveryEnvelope: current.recoveryEnvelope,
        }),
      }
    );
    if (!saved) throw new Error('Failed to rotate sync passphrase.');
    this.masterKeyEnvelope = saved;
  }

  async regenerateRecoveryKey(): Promise<{ recoveryKeyFormatted: string }> {
    this.error$.next(null);
    if (!this.masterKey || !this.accessToken) {
      throw new Error(
        'Unlock your sync encryption before generating a new recovery key.'
      );
    }
    const current =
      this.masterKeyEnvelope ??
      (await this.requestJson<NotaSyncMasterKeyEnvelope>('/v1/keys/master'));
    if (!current) {
      throw new Error('Master key envelope was not found on the server.');
    }
    const recoveryKey = generateRecoveryKey();
    const recoveryKeyFormatted = await formatRecoveryKey(recoveryKey);
    try {
      const recoveryEnvelope = await wrapMasterKeyWithRecoveryKey(
        this.masterKey,
        recoveryKey
      );
      const saved = await this.requestJson<NotaSyncMasterKeyEnvelope>(
        '/v1/keys/master',
        {
          method: 'PUT',
          body: JSON.stringify({
            expectedVersion: current.version,
            passphraseEnvelope: current.passphraseEnvelope,
            recoveryEnvelope: {
              ...recoveryEnvelope,
              account: current.recoveryEnvelope.account,
            },
          }),
        }
      );
      if (!saved) throw new Error('Failed to rotate recovery key.');
      this.masterKeyEnvelope = saved;
      this.pendingRecoveryKey$.next(recoveryKeyFormatted);
      return { recoveryKeyFormatted };
    } finally {
      zeroBytes(recoveryKey);
    }
  }

  async lock(): Promise<void> {
    this.manuallyLocked = true;
    this.clearInMemoryKeys();
    await this.persistVault(false);
    if (this.accessToken) {
      this.status$.next(
        this.masterKeyEnvelope ? 'signed-in-locked' : 'signed-in-needs-setup'
      );
    } else {
      this.status$.next('signed-out');
    }
    this.bumpKeyVersion();
  }

  async signOut(): Promise<void> {
    this.cancelPairing();
    const token = this.accessToken;
    const serverUrl = this.serverUrl$.value;
    this.activeOAuthAbort?.abort();
    await this.resetSignedOutState();
    if (token) {
      void fetch(`${serverUrl}/v1/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
    }
  }

  async handleUnauthorized(): Promise<void> {
    await this.resetSignedOutState(
      'Your Nota Sync session expired. Please sign in again.'
    );
  }

  private async resetSignedOutState(errorMsg: string | null = null) {
    this.clearInMemoryKeys();
    this.accessToken = null;
    this.expiresAt = null;
    this.masterKeyEnvelope = null;
    this.accountUnlockEnabled$.next(false);
    this.user$.next(null);
    this.quotaRequest = undefined;
    this.quota$.next(null);
    this.pendingWorkspaceOpen$.next(false);
    this.remoteWorkspaces$.next([]);
    this.status$.next('signed-out');
    this.error$.next(errorMsg);
    await this.clearStoredVault().catch(() => undefined);
    this.bumpKeyVersion();
  }

  async openBilling(action: 'checkout' | 'portal') {
    if (!canOpenBilling() || this.quota$.value?.billing?.action !== action) {
      throw new Error('Refresh your plan to check billing availability.');
    }
    const accountId = this.user$.value?.id;
    const result = await this.requestJson<{ url: string }>(
      '/v1/billing/' + action,
      { method: 'POST' }
    );
    if (accountId && accountId === this.user$.value?.id) {
      this.urlService.openExternal(checkedBillingUrl(action, result?.url));
    }
  }

  async refreshQuota(): Promise<NotaSyncQuota | null> {
    if (!this.accessToken) return null;
    if (this.quotaRequest) return this.quotaRequest;
    const request = this.requestJson<NotaSyncQuota>('/v1/account/quota', {
      cache: 'no-store',
    });
    this.quotaRequest = request;
    try {
      const quota = await request;
      if (this.quotaRequest === request) this.quota$.next(quota);
      return quota;
    } finally {
      if (this.quotaRequest === request) this.quotaRequest = undefined;
    }
  }

  async listSignedInDevices(
    signal: AbortSignal
  ): Promise<NotaSyncDevice[] | null> {
    const result = await this.requestJson<{ devices: NotaSyncDevice[] }>(
      '/v1/account/devices',
      { signal, cache: 'no-store' },
      { allowNotFound: true }
    );
    return result?.devices ?? null;
  }

  async refreshRemoteWorkspaces({ openFirst = false } = {}): Promise<
    NotaSyncRemoteWorkspace[]
  > {
    const session = this.accessToken;
    if (!session) return [];
    // Recheck a pending approval even after the sign-in panel closes.
    const waitingForApproval = () =>
      this.status$.value === 'signed-in-locked' &&
      !this.manuallyLocked &&
      !this.approvalPauses;
    if (openFirst && waitingForApproval()) {
      const approved = await this.hasAccountUnlock();
      if (session !== this.accessToken) return [];
      if (approved && waitingForApproval()) {
        await this.retryAccountSync();
        if (session !== this.accessToken) return [];
        if (this.masterKey) this.pendingWorkspaceOpen$.next(true);
        return this.remoteWorkspaces$.value;
      }
    }
    // An offline launch may have restored only the session. Discover the
    // existing key on reconnect without ever creating a replacement key.
    if (openFirst && this.status$.value === 'signed-in-needs-setup') {
      await this.syncAccountState();
      if (session !== this.accessToken) return [];
      if (this.masterKey) this.pendingWorkspaceOpen$.next(true);
      return this.remoteWorkspaces$.value;
    }
    const res = await this.requestJson<{
      workspaces: NotaSyncRemoteWorkspace[];
    }>('/v1/workspaces');
    if (session !== this.accessToken) return [];
    const workspaces = res?.workspaces ?? [];
    if (this.masterKey) {
      await this.unwrapAllWorkspaceKeys(workspaces);
      if (session !== this.accessToken) return [];
    }
    const firstArrival =
      this.status$.value === 'unlocked' &&
      !this.remoteWorkspaces$.value.length &&
      workspaces.length > 0;
    this.remoteWorkspaces$.next(workspaces);
    if (firstArrival) {
      this.bumpKeyVersion();
      if (openFirst) this.pendingWorkspaceOpen$.next(true);
    }
    return workspaces;
  }

  async ensureRemoteWorkspace(
    workspaceId: string,
    blobStorageMode: NotaSyncBlobStorageMode = 'nota-s3',
    onlyIfEmpty = false
  ): Promise<{
    workspace: NotaSyncRemoteWorkspace;
    workspaceKey: Uint8Array;
  }> {
    const user = this.user$.value;
    if (!this.accessToken || !this.masterKey || !user) {
      throw new Error(
        'Sign in to Nota and unlock your notes before starting sync.'
      );
    }

    const masterKey = this.masterKey;
    const existing = this.remoteWorkspaces$.value.find(
      ws => ws.id === workspaceId
    );
    if (existing) {
      let wk = this.workspaceKeys.get(workspaceId);
      if (!wk) {
        wk = await unwrapWorkspaceKey(
          existing.wrappedWorkspaceKey,
          this.masterKey,
          { accountId: user.id, workspaceId }
        );
        if (masterKey !== this.masterKey) {
          zeroBytes(wk);
          throw new Error('The signed-in account changed. Try syncing again.');
        }
        this.workspaceKeys.set(workspaceId, wk);
        this.bumpKeyVersion();
      }
      return { workspace: existing, workspaceKey: wk.slice() };
    }

    const wk = generateWorkspaceKey();
    const wrappedWorkspaceKey = await wrapWorkspaceKey(wk, this.masterKey, {
      accountId: user.id,
      workspaceId,
    });
    if (masterKey !== this.masterKey) {
      zeroBytes(wk);
      throw new Error('The signed-in account changed. Try syncing again.');
    }
    const res = await this.requestJson<{ workspace: NotaSyncRemoteWorkspace }>(
      '/v1/workspaces',
      {
        method: 'POST',
        body: JSON.stringify({
          id: workspaceId,
          wrappedWorkspaceKey,
          blobStorageMode,
          onlyIfEmpty,
        }),
      }
    ).catch(async error => {
      zeroBytes(wk);
      if (
        onlyIfEmpty &&
        error instanceof SyncConflictError &&
        masterKey === this.masterKey
      ) {
        const remote = await this.refreshRemoteWorkspaces();
        if (remote.length)
          throw new FirstWorkspaceExistsError('Another device started sync.');
      }
      throw error;
    });
    if (!res?.workspace || masterKey !== this.masterKey) {
      zeroBytes(wk);
      throw new Error('Failed to register encrypted workspace on Nota Sync.');
    }

    this.workspaceKeys.set(workspaceId, wk);
    this.remoteWorkspaces$.next([
      ...this.remoteWorkspaces$.value.filter(w => w.id !== workspaceId),
      res.workspace,
    ]);
    this.bumpKeyVersion();
    return { workspace: res.workspace, workspaceKey: wk.slice() };
  }

  async deleteRemoteWorkspace(workspaceId: string): Promise<void> {
    await this.requestJson<void>(
      `/v1/workspaces/${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
    const existingKey = this.workspaceKeys.get(workspaceId);
    zeroBytes(existingKey);
    this.workspaceKeys.delete(workspaceId);
    this.remoteWorkspaces$.next(
      this.remoteWorkspaces$.value.filter(ws => ws.id !== workspaceId)
    );
    this.bumpKeyVersion();
    await this.refreshQuota().catch(() => undefined);
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getWorkspaceKey(workspaceId: string): Uint8Array | null {
    const key = this.workspaceKeys.get(workspaceId);
    return key ? key.slice() : null;
  }

  getCredentialsForWorkspace(workspaceId: string): NotaSyncCredentials {
    const isUnlocked = this.status$.value === 'unlocked';
    const workspaceKey = isUnlocked ? this.getWorkspaceKey(workspaceId) : null;
    return {
      serverBaseUrl: this.serverUrl$.value,
      accessToken: isUnlocked ? this.accessToken : null,
      maxBlobBytes: this.quota$.value?.maxBlobBytes,
      workspaceKey,
    };
  }
}
