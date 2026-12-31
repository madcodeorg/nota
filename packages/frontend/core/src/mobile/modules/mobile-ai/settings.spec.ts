// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';

import {
  getMobileAIApiKey,
  removeMobileAIApiKey,
  setMobileAIApiKey,
} from './settings';

const storageKey = 'nota:mobile-ai-key:openai';

function installStorage(initial: string | null = null) {
  let saved = initial;
  const secureStorage = {
    getSecret: vi.fn(async () => saved),
    setSecret: vi.fn(async (_key: string, value: string) => {
      saved = value;
    }),
    removeSecret: vi.fn(async () => {
      saved = null;
    }),
  };
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('__apis', { secureStorage });
  return secureStorage;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

test('refuses plaintext persistence with a missing bridge or a web preview bridge', async () => {
  vi.stubGlobal('__apis', undefined);
  await expect(setMobileAIApiKey('openai', 'new')).rejects.toThrow(
    /secure storage/i
  );
  expect(window.localStorage.getItem(storageKey)).toBeNull();
  await expect(getMobileAIApiKey('custom')).resolves.toBeNull();

  const storage = installStorage();
  vi.stubGlobal('Capacitor', { isNativePlatform: () => false });
  window.localStorage.setItem(storageKey, 'legacy');
  await expect(setMobileAIApiKey('openai', 'new')).rejects.toThrow(
    /secure storage/i
  );
  await expect(getMobileAIApiKey('openai')).rejects.toThrow(/clear/i);
  expect(storage.getSecret).not.toHaveBeenCalled();
  expect(storage.setSecret).not.toHaveBeenCalled();
  expect(window.localStorage.getItem(storageKey)).toBe('legacy');
  await removeMobileAIApiKey('openai');
  expect(window.localStorage.getItem(storageKey)).toBeNull();
});

test('migrates an older key and removes stale plaintext without overwriting a secure key', async () => {
  const storage = installStorage();
  window.localStorage.setItem(storageKey, ' legacy ');
  await expect(getMobileAIApiKey('openai')).resolves.toBe('legacy');
  expect(storage.setSecret).toHaveBeenCalledWith(storageKey, 'legacy');
  expect(window.localStorage.getItem(storageKey)).toBeNull();

  window.localStorage.setItem(storageKey, 'stale');
  await expect(getMobileAIApiKey('openai')).resolves.toBe('legacy');
  expect(storage.setSecret).toHaveBeenCalledOnce();
  expect(window.localStorage.getItem(storageKey)).toBeNull();
});

test('keeps a legacy key for retry until the secure copy can be read back', async () => {
  const storage = installStorage();
  window.localStorage.setItem(storageKey, 'legacy');
  storage.setSecret.mockRejectedValueOnce(new Error('locked'));
  await expect(getMobileAIApiKey('openai')).rejects.toThrow(/retry/i);
  expect(window.localStorage.getItem(storageKey)).toBe('legacy');
  storage.setSecret.mockResolvedValueOnce(undefined);
  await expect(getMobileAIApiKey('openai')).rejects.toThrow(/retry/i);
  expect(window.localStorage.getItem(storageKey)).toBe('legacy');
  await expect(getMobileAIApiKey('openai')).resolves.toBe('legacy');
  expect(window.localStorage.getItem(storageKey)).toBeNull();
});

test('reports a failed native clear if secure storage cannot be reached', async () => {
  vi.stubGlobal('BUILD_CONFIG', { ...BUILD_CONFIG, isIOS: true });
  const storage = installStorage('saved');
  storage.removeSecret.mockRejectedValueOnce(new Error('locked'));
  await expect(removeMobileAIApiKey('openai')).rejects.toThrow(/retry/i);
  await expect(getMobileAIApiKey('openai')).resolves.toBe('saved');

  vi.stubGlobal('__apis', undefined);
  await expect(removeMobileAIApiKey('openai')).rejects.toThrow(
    /secure storage/i
  );
});

test('an in-flight migration cannot override a replacement or resurrect a cleared key', async () => {
  const storage = installStorage();
  window.localStorage.setItem(storageKey, 'legacy');
  await Promise.all([
    getMobileAIApiKey('openai'),
    setMobileAIApiKey('openai', 'new'),
  ]);
  await expect(getMobileAIApiKey('openai')).resolves.toBe('new');
  expect(window.localStorage.getItem(storageKey)).toBeNull();

  storage.getSecret.mockResolvedValueOnce(null);
  window.localStorage.setItem(storageKey, 'legacy');
  await Promise.all([
    getMobileAIApiKey('openai'),
    removeMobileAIApiKey('openai'),
  ]);
  await expect(getMobileAIApiKey('openai')).resolves.toBeNull();
  expect(window.localStorage.getItem(storageKey)).toBeNull();
});
