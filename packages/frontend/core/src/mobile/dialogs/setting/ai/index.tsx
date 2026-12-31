import { Button, notify, Switch } from '@nota/component';
import {
  getMobileAIEndpointError,
  getMobileAIProviderMeta,
  hasMobileAIApiKey,
  MOBILE_AI_PROVIDERS,
  type MobileAIProviderId,
  type MobileAISettings,
  readMobileAISettings,
  removeMobileAIApiKey,
  setMobileAIApiKey,
  writeMobileAISettings,
} from '@nota/core/mobile/modules/mobile-ai';
import { useEffect, useMemo, useState } from 'react';

import { SettingDropdownSelect } from '../dropdown-select';
import { SettingGroup } from '../group';
import { RowLayout } from '../row.layout';
import * as styles from '../style.css';

export const MobileAISettingGroup = () => {
  const [settings, setSettings] =
    useState<MobileAISettings>(readMobileAISettings);
  const [hasKey, setHasKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState(settings.model);
  const [baseUrlInput, setBaseUrlInput] = useState(settings.baseUrl);
  const [savingKey, setSavingKey] = useState(false);
  const endpointError =
    settings.provider === 'custom' && baseUrlInput.trim()
      ? getMobileAIEndpointError(baseUrlInput)
      : null;

  const providerMeta = useMemo(
    () => getMobileAIProviderMeta(settings.provider),
    [settings.provider]
  );

  useEffect(() => {
    let active = true;
    hasMobileAIApiKey(settings.provider)
      .then(saved => {
        if (active) setHasKey(saved);
      })
      .catch(error => {
        if (active)
          setKeyError(
            error instanceof Error
              ? error.message
              : 'Reopen Nota to retry secure storage.'
          );
      });
    return () => {
      active = false;
    };
  }, [settings.provider]);

  const providerOptions = useMemo(
    () =>
      MOBILE_AI_PROVIDERS.map(provider => ({
        label: provider.label,
        value: provider.id,
      })),
    []
  );

  const handleProviderChange = (provider: MobileAIProviderId) => {
    if (savingKey || provider === settings.provider) return;
    const nextMeta = getMobileAIProviderMeta(provider);
    const updated = writeMobileAISettings({
      provider,
      model: nextMeta.defaultModel,
    });
    setSettings(updated);
    setModelInput(updated.model);
    setBaseUrlInput(updated.baseUrl);
    setHasKey(false);
    setKeyError(null);
    setApiKeyInput('');
  };

  const handleSaveModel = () => {
    const updated = writeMobileAISettings({ model: modelInput });
    setSettings(updated);
    setModelInput(updated.model);
  };

  const handleSaveBaseUrl = () => {
    if (endpointError) return;
    const updated = writeMobileAISettings({ baseUrl: baseUrlInput });
    setSettings(updated);
    setBaseUrlInput(updated.baseUrl);
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    try {
      await setMobileAIApiKey(settings.provider, apiKeyInput);
      setApiKeyInput('');
      setKeyError(null);
      setHasKey(true);
      notify.success({
        title: `${providerMeta.label} API key saved`,
        message: 'Stored privately on this device.',
      });
    } catch (error) {
      notify.error({
        title: 'Failed to save API key',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearApiKey = async () => {
    setSavingKey(true);
    try {
      await removeMobileAIApiKey(settings.provider);
      setHasKey(false);
      setKeyError(null);
      setApiKeyInput('');
      notify.success({ title: `${providerMeta.label} API key removed` });
    } catch (error) {
      setKeyError(
        error instanceof Error ? error.message : 'Retry clearing the API key.'
      );
    } finally {
      setSavingKey(false);
    }
  };

  const handleWorkspaceSearchChange = (checked: boolean) => {
    const updated = writeMobileAISettings({ useWorkspaceSearch: checked });
    setSettings(updated);
  };

  return (
    <SettingGroup id="mobile-setting-ai" title="Nota AI">
      <RowLayout label="Provider">
        <SettingDropdownSelect<MobileAIProviderId>
          options={providerOptions}
          value={settings.provider}
          onChange={handleProviderChange}
        />
      </RowLayout>

      <RowLayout label="Model ID">
        <input
          type="text"
          value={modelInput}
          onChange={e => setModelInput(e.target.value)}
          onBlur={handleSaveModel}
          placeholder={providerMeta.defaultModel}
          aria-label="Mobile AI model"
          data-testid="mobile-ai-model-input"
          className={styles.settingInlineInput}
        />
      </RowLayout>

      {settings.provider === 'custom' ? (
        <div className={styles.stackedSettingItem}>
          <div className={styles.baseSettingItemName}>Endpoint URL</div>
          <input
            type="url"
            value={baseUrlInput}
            onChange={e => setBaseUrlInput(e.target.value)}
            onBlur={handleSaveBaseUrl}
            placeholder="https://ai.example.com/v1"
            aria-label="Custom AI base URL"
            aria-invalid={Boolean(endpointError)}
            aria-describedby="mobile-ai-endpoint-help"
            data-testid="mobile-ai-base-url-input"
            className={styles.settingInput}
          />
          <small
            id="mobile-ai-endpoint-help"
            role={endpointError ? 'alert' : undefined}
          >
            {endpointError ??
              'Use an OpenAI-compatible base URL. The iOS and Android apps require HTTPS.'}
          </small>
        </div>
      ) : null}

      <div className={styles.stackedSettingItem}>
        <div className={styles.stackedSettingHeader}>
          <span className={styles.baseSettingItemName}>
            {providerMeta.label} API key
          </span>
          {hasKey ? (
            <span className={styles.settingStatusBadge}>Saved</span>
          ) : null}
        </div>
        <div className={styles.stackedInputRow}>
          <input
            type="password"
            disabled={savingKey}
            value={apiKeyInput}
            onChange={e => setApiKeyInput(e.target.value)}
            placeholder={hasKey ? 'Replace key' : 'Paste key'}
            aria-label="API Key"
            data-testid="mobile-ai-api-key-input"
            className={styles.settingInput}
          />
          <Button
            size="default"
            variant="primary"
            loading={savingKey}
            disabled={
              savingKey || !apiKeyInput.trim() || Boolean(endpointError)
            }
            onClick={() => {
              handleSaveApiKey().catch(() => undefined);
            }}
            data-testid="mobile-ai-save-key"
          >
            Save
          </Button>
          {hasKey || keyError ? (
            <Button
              size="default"
              disabled={savingKey}
              onClick={() => {
                handleClearApiKey().catch(() => undefined);
              }}
              data-testid="mobile-ai-clear-key"
            >
              Clear
            </Button>
          ) : null}
        </div>
        {keyError ? <small role="alert">{keyError}</small> : null}
      </div>

      <RowLayout label="Use workspace context">
        <Switch
          checked={settings.useWorkspaceSearch}
          onChange={handleWorkspaceSearchChange}
          data-testid="mobile-ai-workspace-search-switch"
        />
      </RowLayout>
    </SettingGroup>
  );
};
