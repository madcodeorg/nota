import { Capacitor, registerPlugin } from '@capacitor/core';

export const MOBILE_GOOGLE_SESSION_STORAGE_KEY = 'nota:google-session:v1';

export interface SecureStoragePlugin {
  getItem(options: { key: string }): Promise<{ value: string | null }>;
  setItem(options: { key: string; value: string }): Promise<void>;
  removeItem(options: { key: string }): Promise<void>;
}

export interface MobileSecureStorage {
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string): Promise<void>;
  removeSecret(key: string): Promise<void>;
}

export interface MobileSecureGoogleSessionApi {
  getSession(): Promise<unknown>;
  setSession(
    session: unknown,
    mutationId?: string
  ): Promise<{ connected: boolean; mutationId?: string }>;
  clearSession(
    mutationId?: string
  ): Promise<{ connected: boolean; mutationId?: string }>;
}

const NativeSecureStorage =
  registerPlugin<SecureStoragePlugin>('NotaSecureStorage');

export function createMobileSecureStorage(
  plugin: SecureStoragePlugin = NativeSecureStorage,
  isNativePlatform: () => boolean = () => Capacitor.isNativePlatform()
): MobileSecureStorage {
  return {
    async getSecret(key: string): Promise<string | null> {
      if (isNativePlatform()) {
        const result = await plugin.getItem({ key });
        return typeof result?.value === 'string' ? result.value : null;
      }
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },

    async setSecret(key: string, value: string): Promise<void> {
      if (isNativePlatform()) {
        await plugin.setItem({ key, value });
        return;
      }
      window.localStorage.setItem(key, value);
    },

    async removeSecret(key: string): Promise<void> {
      if (isNativePlatform()) {
        await plugin.removeItem({ key });
        return;
      }
      window.localStorage.removeItem(key);
    },
  };
}

export function createMobileSecureGoogleAuthApi(
  storage: MobileSecureStorage = createMobileSecureStorage()
): MobileSecureGoogleSessionApi {
  return {
    async getSession(): Promise<unknown> {
      const raw = await storage.getSecret(MOBILE_GOOGLE_SESSION_STORAGE_KEY);
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    },

    async setSession(session: unknown, mutationId?: string) {
      await storage.setSecret(
        MOBILE_GOOGLE_SESSION_STORAGE_KEY,
        JSON.stringify(session)
      );
      return {
        connected: true,
        ...(mutationId ? { mutationId } : {}),
      };
    },

    async clearSession(mutationId?: string) {
      await storage.removeSecret(MOBILE_GOOGLE_SESSION_STORAGE_KEY);
      return {
        connected: false,
        ...(mutationId ? { mutationId } : {}),
      };
    },
  };
}

export function installMobileSecureApis(
  storage: MobileSecureStorage = createMobileSecureStorage()
) {
  const googleAuth = createMobileSecureGoogleAuthApi(storage);
  const globalRecord = globalThis as {
    __apis?: {
      googleAuth?: MobileSecureGoogleSessionApi;
      secureStorage?: MobileSecureStorage;
    };
  };
  globalRecord.__apis = {
    ...globalRecord.__apis,
    googleAuth,
    secureStorage: storage,
  };
  return { googleAuth, secureStorage: storage };
}
