import { Button } from '@nota/component';
import { useContext, useSyncExternalStore } from 'react';

import {
  MobileAppContext,
  type MobileUpdates,
  type MobileUpdateState,
} from '../../modules/native-app';
import { SettingGroup } from './group';
import { RowLayout } from './row.layout';

function describe(state: MobileUpdateState) {
  const staged = state.stagedEditor
    ? `Editor update ${state.stagedEditor} is ready. It applies when you leave or reopen Nota.`
    : undefined;
  const rollback = state.failedEditor
    ? `Editor update ${state.failedEditor} could not start. Nota restored the previous editor.`
    : undefined;
  if (state.phase === 'error')
    return [staged ?? rollback, state.error].filter(Boolean).join(' ');
  if (state.nativeTarget === 'github') return 'Private beta';
  if (state.phase === 'disabled')
    return 'Updates are unavailable for this build.';
  if (state.phase === 'checking') return 'Checking for updates…';
  if (state.phase === 'downloading') return 'Downloading editor update…';
  if (staged) return staged;
  if (state.availableEditor)
    return `Editor update ${state.availableEditor} is available.`;
  if (state.nativeVersion) return `Nota ${state.nativeVersion} is available.`;
  if (rollback) return rollback;
  return state.phase === 'checked' ? 'Up to date' : 'Ready to check';
}

function UpdateControls({ updates }: { updates: MobileUpdates }) {
  const state = useSyncExternalStore(updates.subscribe, updates.snapshot);
  const busy = state.phase === 'checking' || state.phase === 'downloading';
  const privateBeta = state.nativeTarget === 'github';
  return (
    <SettingGroup title="Updates" data-testid="mobile-updates">
      {state.appVersion && (
        <RowLayout label="Installed">
          {state.appVersion} (build {state.build})
          {state.editorSequence ? ` · editor ${state.editorSequence}` : ''}
        </RowLayout>
      )}
      <RowLayout
        label={
          <span role="status" data-testid="mobile-updates-status">
            {describe(state)}
          </span>
        }
      >
        {state.phase !== 'disabled' && (
          <Button
            data-testid="mobile-updates-check"
            size="default"
            disabled={busy}
            onClick={() => {
              const action = privateBeta
                ? updates.openNativeUpdate
                : updates.check;
              action().catch(console.error);
            }}
          >
            {privateBeta ? 'View releases' : 'Check'}
          </Button>
        )}
      </RowLayout>
      {state.availableEditor && (
        <RowLayout label={`Editor update ${state.availableEditor}`}>
          <Button
            data-testid="mobile-updates-download"
            size="default"
            disabled={busy}
            onClick={() => {
              updates.download().catch(console.error);
            }}
          >
            Download
          </Button>
        </RowLayout>
      )}
      {state.nativeVersion && (
        <RowLayout label={`App update ${state.nativeVersion}`}>
          <Button
            data-testid="mobile-updates-native"
            size="default"
            disabled={busy}
            onClick={() => {
              updates.openNativeUpdate().catch(console.error);
            }}
          >
            {state.nativeTarget === 'apk'
              ? 'Get preview APK'
              : state.nativeTarget === 'apple'
                ? 'Open App Store'
                : 'Open Play Store'}
          </Button>
        </RowLayout>
      )}
    </SettingGroup>
  );
}

export function UpdatesSettingGroup() {
  const updates = useContext(MobileAppContext)?.updates;
  return updates ? <UpdateControls updates={updates} /> : null;
}
