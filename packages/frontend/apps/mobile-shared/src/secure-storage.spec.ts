/**
 * @vitest-environment happy-dom
 */

import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  createMobileSecureGoogleAuthApi,
  createMobileSecureStorage,
  installMobileSecureApis,
  MOBILE_GOOGLE_SESSION_STORAGE_KEY,
  type SecureStoragePlugin,
} from './secure-storage';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete (globalThis as { __apis?: unknown }).__apis;
});

describe('mobile secure storage bridge', () => {
  test('delegates secrets to native Capacitor Keychain/Keystore plugin when running natively', async () => {
    const store = new Map<string, string>();
    const plugin: SecureStoragePlugin = {
      getItem: vi.fn(async ({ key }) => ({ value: store.get(key) ?? null })),
      setItem: vi.fn(async ({ key, value }) => {
        store.set(key, value);
      }),
      removeItem: vi.fn(async ({ key }) => {
        store.delete(key);
      }),
    };

    const storage = createMobileSecureStorage(plugin, () => true);

    await storage.setSecret('api-key', 'secret-123');
    expect(plugin.setItem).toHaveBeenCalledWith({
      key: 'api-key',
      value: 'secret-123',
    });
    expect(window.localStorage.getItem('api-key')).toBeNull();

    await expect(storage.getSecret('api-key')).resolves.toBe('secret-123');

    await storage.removeSecret('api-key');
    expect(plugin.removeItem).toHaveBeenCalledWith({ key: 'api-key' });
    await expect(storage.getSecret('api-key')).resolves.toBeNull();
  });

  test('falls back to localStorage on non-native mobile web previews', async () => {
    const plugin: SecureStoragePlugin = {
      getItem: vi.fn(),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    const storage = createMobileSecureStorage(plugin, () => false);

    await storage.setSecret('web-secret', 'abc');
    expect(plugin.setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('web-secret')).toBe('abc');
    await expect(storage.getSecret('web-secret')).resolves.toBe('abc');

    await storage.removeSecret('web-secret');
    await expect(storage.getSecret('web-secret')).resolves.toBeNull();
  });

  test('persists, handles corrupt JSON gracefully, and clears Google sessions', async () => {
    const backed = new Map<string, string>();
    const storage = {
      getSecret: vi.fn(async (key: string) => backed.get(key) ?? null),
      setSecret: vi.fn(async (key: string, value: string) => {
        backed.set(key, value);
      }),
      removeSecret: vi.fn(async (key: string) => {
        backed.delete(key);
      }),
    };

    const api = createMobileSecureGoogleAuthApi(storage);
    await expect(api.getSession()).resolves.toBeNull();

    const payload = {
      tokens: { accessToken: 'tok-1' },
      userInfo: { email: 'user@example.com' },
    };
    await expect(api.setSession(payload, 'mut-1')).resolves.toEqual({
      connected: true,
      mutationId: 'mut-1',
    });
    await expect(api.getSession()).resolves.toEqual(payload);

    backed.set(MOBILE_GOOGLE_SESSION_STORAGE_KEY, '{invalid-json');
    await expect(api.getSession()).resolves.toBeNull();

    await expect(api.clearSession('mut-2')).resolves.toEqual({
      connected: false,
      mutationId: 'mut-2',
    });
    await expect(api.getSession()).resolves.toBeNull();
  });

  test('installs globalThis.__apis without overwriting sibling APIs', () => {
    (globalThis as { __apis?: Record<string, unknown> }).__apis = {
      customBridge: 'keep-me',
    };
    const storage = createMobileSecureStorage(undefined, () => false);

    const installed = installMobileSecureApis(storage);
    const apis = (globalThis as { __apis?: Record<string, unknown> }).__apis;

    expect(apis?.customBridge).toBe('keep-me');
    expect(apis?.secureStorage).toBe(storage);
    expect(apis?.googleAuth).toBe(installed.googleAuth);
  });
});
