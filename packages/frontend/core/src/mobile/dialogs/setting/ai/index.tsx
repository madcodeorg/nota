import { Button, notify, Switch } from '@nota/component';
import {
  getMobileAIApiKey,
  getMobileAIProviderMeta,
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
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState(settings.model);
  const [baseUrlInput, setBaseUrlInput] = useState(settings.baseUrl);
  const [savingKey, setSavingKey] = useState(false);

  const providerMeta = useMemo(
    () => getMobileAIProviderMeta(settings.provider),
    [settings.provider]
  );

  useEffect(() => {
    let active = true;
    getMobileAIApiKey(settings.provider)
      .then(key => {
        if (active) setHasKey(Boolean(key));
      })
      .catch(() => {
        if (active) setHasKey(false);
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
    const nextMeta = getMobileAIProviderMeta(provider);
    const updated = writeMobileAISettings({
      provider,
      model: nextMeta.defaultModel,
    });
    setSettings(updated);
    setModelInput(updated.model);
    setApiKeyInput('');
  };

  const handleSaveModel = () => {
    const updated = writeMobileAISettings({ model: modelInput });
    setSettings(updated);
    setModelInput(updated.model);
  };

  const handleSaveBaseUrl = () => {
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
      setApiKeyInput('');
      notify.success({ title: `${providerMeta.label} API key removed` });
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
            placeholder="http://192.168.1.10:11434/v1"
            aria-label="Custom AI base URL"
            data-testid="mobile-ai-base-url-input"
            className={styles.settingInput}
          />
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
            disabled={!apiKeyInput.trim()}
            onClick={() => {
              handleSaveApiKey().catch(() => undefined);
            }}
            data-testid="mobile-ai-save-key"
          >
            Save
          </Button>
          {hasKey ? (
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
