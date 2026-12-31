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
  return (
    (
      globalThis as {
        __apis?: { secureStorage?: GlobalMobileSecureStorage };
      }
    ).__apis?.secureStorage ?? null
  );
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

export async function getMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<string | null> {
  const storageKey = `${API_KEY_PREFIX}${provider}`;
  const secure = getSecureStorage();
  if (secure) {
    const value = await secure.getSecret(storageKey);
    return value && value.trim() ? value.trim() : null;
  }
  try {
    const value = window.localStorage.getItem(storageKey);
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export async function setMobileAIApiKey(
  provider: MobileAIProviderId,
  apiKey: string
): Promise<void> {
  const storageKey = `${API_KEY_PREFIX}${provider}`;
  const normalized = apiKey.trim();
  const secure = getSecureStorage();
  if (!normalized) {
    await removeMobileAIApiKey(provider);
    return;
  }
  if (secure) {
    await secure.setSecret(storageKey, normalized);
    notifyMobileAISettingsChanged();
    return;
  }
  window.localStorage.setItem(storageKey, normalized);
  notifyMobileAISettingsChanged();
}

export async function removeMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<void> {
  const storageKey = `${API_KEY_PREFIX}${provider}`;
  const secure = getSecureStorage();
  if (secure) {
    await secure.removeSecret(storageKey);
    notifyMobileAISettingsChanged();
    return;
  }
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore restricted environments.
  }
  notifyMobileAISettingsChanged();
}

export async function hasMobileAIApiKey(
  provider: MobileAIProviderId
): Promise<boolean> {
  const value = await getMobileAIApiKey(provider);
  return Boolean(value);
}
