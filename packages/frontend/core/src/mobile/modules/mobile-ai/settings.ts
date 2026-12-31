export type MobileAIProviderId =
  'openai' | 'anthropic' | 'google' | 'openrouter' | 'custom';

export interface MobileAISettings {
  provider: MobileAIProviderId;
  model: string;
  baseUrl: string;
  useWorkspaceSearch: boolean;
}

export interface MobileAIProviderMeta {
  id: MobileAIProviderId;
  label: string;
  defaultModel: string;
  requiresApiKey: boolean;
  requiresBaseUrl: boolean;
}

export const MOBILE_AI_PROVIDERS: readonly MobileAIProviderMeta[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    requiresApiKey: true,
    requiresBaseUrl: false,
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    defaultModel: 'claude-3-5-sonnet-latest',
    requiresApiKey: true,
    requiresBaseUrl: false,
  },
  {
    id: 'google',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    requiresApiKey: true,
    requiresBaseUrl: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4o-mini',
    requiresApiKey: true,
    requiresBaseUrl: false,
  },
  {
    id: 'custom',
    label: 'Custom / Local Endpoint',
    defaultModel: 'qwen3.5:2b',
    requiresApiKey: false,
    requiresBaseUrl: true,
  },
];

export const DEFAULT_MOBILE_AI_SETTINGS: MobileAISettings = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  baseUrl: '',
  useWorkspaceSearch: true,
};

const SETTINGS_STORAGE_KEY = 'nota:mobile-ai-settings:v1';
const API_KEY_PREFIX = 'nota:mobile-ai-key:';
export const MOBILE_AI_SETTINGS_CHANGED_EVENT =
  'nota:mobile-ai-settings-changed';

function notifyMobileAISettingsChanged() {
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function'
  ) {
    window.dispatchEvent(new Event(MOBILE_AI_SETTINGS_CHANGED_EVENT));
  }
}

interface GlobalMobileSecureStorage {
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string): Promise<void>;
  removeSecret(key: string): Promise<void>;
}

function getSecureStorage(): GlobalMobileSecureStorage | null {
  const runtime = globalThis as {
    __apis?: { secureStorage?: GlobalMobileSecureStorage };
    Capacitor?: { isNativePlatform(): boolean };
  };
  // The shared Capacitor bridge uses localStorage in web previews.
  if (
    BUILD_CONFIG.isMobileWeb ||
    (runtime.Capacitor && !runtime.Capacitor.isNativePlatform())
  ) {
    return null;
  }
  return runtime.__apis?.secureStorage ?? null;
}

export function getMobileAIProviderMeta(
  provider: MobileAIProviderId
): MobileAIProviderMeta {
  return (
    MOBILE_AI_PROVIDERS.find(item => item.id === provider) ??
    MOBILE_AI_PROVIDERS[0]
  );
}

export function isValidMobileAIProvider(
  value: unknown
): value is MobileAIProviderId {
  return MOBILE_AI_PROVIDERS.some(item => item.id === value);
}

export function readMobileAISettings(): MobileAISettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOBILE_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MobileAISettings>;
    const provider = isValidMobileAIProvider(parsed.provider)
      ? parsed.provider
      : DEFAULT_MOBILE_AI_SETTINGS.provider;
    const meta = getMobileAIProviderMeta(provider);
    return {
      provider,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : meta.defaultModel,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '',
      useWorkspaceSearch: parsed.useWorkspaceSearch !== false,
    };
  } catch {
    return { ...DEFAULT_MOBILE_AI_SETTINGS };
  }
}

export function writeMobileAISettings(
  next: Partial<MobileAISettings>
): MobileAISettings {
  const current = readMobileAISettings();
  const provider =
    next.provider && isValidMobileAIProvider(next.provider)
      ? next.provider
      : current.provider;
  const meta = getMobileAIProviderMeta(provider);
  const merged: MobileAISettings = {
    provider,
    model:
      typeof next.model === 'string'
        ? next.model.trim() || meta.defaultModel
        : provider !== current.provider
          ? meta.defaultModel
          : current.model,
    baseUrl:
      typeof next.baseUrl === 'string' ? next.baseUrl.trim() : current.baseUrl,
    useWorkspaceSearch:
      typeof next.useWorkspaceSearch === 'boolean'
        ? next.useWorkspaceSearch
        : current.useWorkspaceSearch,
  };
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors in restricted environments.
  }
  notifyMobileAISettingsChanged();
  return merged;
}

// A read can migrate a key. Finish it before a concurrent replacement or clear.
let pendingKeyOperation = Promise.resolve();

function runKeyOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingKeyOperation.then(operation);
  pendingKeyOperation = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

function readLegacyKey(storageKey: string) {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function clearLegacyKey(storageKey: string) {
  if (readLegacyKey(storageKey) === null) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    throw new Error(
      'Could not remove the older plaintext key. Reopen Nota and retry.'
    );
  }
}

async function storeAndVerifyKey(
  secure: GlobalMobileSecureStorage,
  storageKey: string,
  value: string
) {
  await secure.setSecret(storageKey, value);
  if ((await secure.getSecret(storageKey)) !== value) {
    throw new Error('Could not verify the saved API key.');
  }
}

export function getMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<string | null> {
  return runKeyOperation(async () => {
    const storageKey = `${API_KEY_PREFIX}${provider}`;
    const secure = getSecureStorage();
    const legacy = readLegacyKey(storageKey)?.trim();
    let saved: string | null;
    try {
      saved = (await secure?.getSecret(storageKey))?.trim() || null;
      if (!saved && legacy) {
        if (!secure) throw new Error('Secure storage unavailable.');
        await storeAndVerifyKey(secure, storageKey, legacy);
        saved = legacy;
      }
    } catch {
      throw new Error(
        legacy
          ? 'An older key is still stored in plain text. Reopen the native app to retry secure storage or clear the key.'
          : 'Could not read secure storage. Unlock your device and reopen Nota to retry.'
      );
    }
    clearLegacyKey(storageKey);
    return saved;
  });
}

export function setMobileAIApiKey(
  provider: MobileAIProviderId,
  apiKey: string
): Promise<void> {
  const normalized = apiKey.trim();
  if (!normalized) return removeMobileAIApiKey(provider);
  return runKeyOperation(async () => {
    const storageKey = `${API_KEY_PREFIX}${provider}`;
    const secure = getSecureStorage();
    if (!secure) {
      throw new Error(
        'Secure storage is unavailable. Open Nota on iOS or Android to save an API key.'
      );
    }
    try {
      await storeAndVerifyKey(secure, storageKey, normalized);
    } catch {
      throw new Error(
        'Could not save to secure storage. Unlock your device and retry.'
      );
    }
    clearLegacyKey(storageKey);
    notifyMobileAISettingsChanged();
  });
}

export function removeMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<void> {
  return runKeyOperation(async () => {
    const storageKey = `${API_KEY_PREFIX}${provider}`;
    const secure = getSecureStorage();
    // Remove plaintext first so the next read cannot migrate a cleared key.
    clearLegacyKey(storageKey);
    if (!secure && (BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid)) {
      throw new Error(
        'Secure storage is unavailable. Reopen Nota and retry clearing the key.'
      );
    }
    try {
      await secure?.removeSecret(storageKey);
    } catch {
      throw new Error(
        'Could not clear secure storage. Unlock your device and retry.'
      );
    }
    notifyMobileAISettingsChanged();
  });
}

export async function hasMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<boolean> {
  const value = await getMobileAIApiKey(provider);
  return Boolean(value);
}
