import { Modal } from '@nota/component/ui/modal';
import { SyncIllustration } from '@nota/core/desktop/components/sync-apps-announcement/illustration';
import { SyncProviders } from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-providers';
import {
  SyncConflictRulesList,
  SyncSafetyPanel,
} from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-safety-panel';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { currentAppVersion } from '@nota/core/modules/nota-sync';
import { useService } from '@nota/infra';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretDownIcon,
  CaretRightIcon,
  CloudCheckIcon,
  DevicesIcon,
  FileArrowDownIcon,
  PencilSimpleLineIcon,
  WifiSlashIcon,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import * as styles from './index.css';
import { hasSeenMobileSetup, MOBILE_SETUP_SEEN_KEY } from './state';

const stepTitles = ['Nota on the go', 'Sync across devices', 'Import & backup'];

export function markMobileSetupSeen(): void {
  try {
    localStorage.setItem(MOBILE_SETUP_SEEN_KEY, '1');
  } catch {
    // Ignore restricted storage environments.
  }
}

export function shouldShowMobileSetup(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasSeenMobileSetup()) return false;
  markMobileSetupSeen();
  return true;
}

function SetupSteps({ finish }: { finish: () => void }) {
  const dialogs = useService(WorkspaceDialogService);
  const [step, setStep] = useState(0);
  const last = step === stepTitles.length - 1;

  const openImport = () => {
    finish();
    dialogs.open('import', undefined);
  };

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        {step > 0 && (
          <button
            className={styles.back}
            type="button"
            onClick={() => setStep(step - 1)}
            aria-label="Back"
          >
            <ArrowLeftIcon size={22} aria-hidden />
          </button>
        )}
        <div
          className={styles.progress}
          role="progressbar"
          aria-label="Mobile setup"
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={stepTitles.length}
        >
          {stepTitles.map((title, index) => (
            <span
              key={title}
              className={styles.segment}
              data-filled={index <= step}
            />
          ))}
        </div>
        <button
          type="button"
          className={styles.skip}
          onClick={finish}
          data-testid="mobile-setup-skip"
        >
          {last ? 'Close' : 'Skip'}
        </button>
      </div>

      {/* Remount the scroll area so every step opens at the top. */}
      <div key={step} className={styles.page}>
        {step === 0 && <SyncIllustration />}
        <div className={styles.content}>
          <h2 className={styles.title} aria-live="polite">
            {stepTitles[step]}
          </h2>
          {step === 0 && (
            <>
              <div className={styles.feature}>
                <WifiSlashIcon aria-hidden size={24} />
                <div>
                  <strong>Write offline</strong>
                  <p className={styles.caption}>
                    Nota saves notes on this device without an account.
                  </p>
                </div>
              </div>
              <div className={styles.feature}>
                <CloudCheckIcon aria-hidden size={24} />
                <div>
                  <strong>Sync across devices</strong>
                  <p className={styles.caption}>
                    Use Nota Cloud or Google Drive.
                  </p>
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p className={styles.subtitle}>
                Sync is optional. You can set it up later in Settings.
              </p>
              <SyncProviders />
              <div className={styles.feature}>
                <DevicesIcon aria-hidden size={24} />
                <p className={styles.caption}>
                  Use the same Nota version on both devices (v
                  {currentAppVersion()}).
                </p>
              </div>
            </>
          )}
          {last && (
            <>
              <button
                type="button"
                className={styles.importAction}
                onClick={openImport}
                data-testid="mobile-setup-import"
              >
                <FileArrowDownIcon size={24} aria-hidden />
                <span>
                  <strong>Import notes</strong>
                  <span className={styles.caption}>
                    Markdown, HTML, Notion exports and more
                  </span>
                </span>
                <CaretRightIcon aria-hidden size={18} />
              </button>
              <SyncSafetyPanel />
              <details>
                <summary className={styles.summary}>
                  How do offline edits merge?
                  <CaretDownIcon
                    aria-hidden
                    size={18}
                    className={styles.chevron}
                  />
                </summary>
                <SyncConflictRulesList />
              </details>
            </>
          )}
        </div>
      </div>

      <footer className={styles.footer}>
        <button
          type="button"
          className={styles.primary}
          onClick={last ? finish : () => setStep(step + 1)}
          data-testid={last ? 'mobile-setup-done' : 'mobile-setup-next'}
        >
          {last ? (
            <>
              <PencilSimpleLineIcon aria-hidden size={20} />
              Start writing
            </>
          ) : (
            <>
              Continue
              <ArrowRightIcon size={20} aria-hidden />
            </>
          )}
        </button>
      </footer>
    </div>
  );
}

export function MobileSetupDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const finish = () => {
    markMobileSetupSeen();
    onClose();
  };

  return (
    <Modal
      open={open}
      onOpenChange={next => {
        if (!next) finish();
      }}
      withoutCloseButton
      animation="none"
      width={490}
      height="min(720px, 90dvh)"
      contentOptions={{
        ['data-testid' as string]: 'mobile-setup-dialog',
        'aria-label': 'Set up Nota on mobile',
        style: {
          padding: 0,
          borderRadius: 24,
          overflow: 'hidden',
          maxHeight: '100%',
        },
      }}
    >
      <SetupSteps finish={finish} />
    </Modal>
  );
}

export function MobileSetupModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (shouldShowMobileSetup()) setOpen(true);
  }, []);

  return <MobileSetupDialog open={open} onClose={() => setOpen(false)} />;
}
