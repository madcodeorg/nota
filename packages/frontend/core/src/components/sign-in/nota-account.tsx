import { AppleIcon, GoogleIcon } from '@blocksuite/icons/rc';
import { SettingRow } from '@nota/component/setting-components';
import { Button } from '@nota/component/ui/button';
import {
  RouteLogic,
  useNavigateHelper,
} from '@nota/core/components/hooks/use-navigate-helper';
import { DevicePairing } from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/device-pairing';
import { NotaSyncPlan } from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/nota-sync-plan';
import * as styles from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/storage.css';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { canSignInWithApple } from '@nota/core/modules/nota-sync/apple-sign-in';
import {
  type WorkspaceMetadata,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { WorkspaceTransformService } from '@nota/core/modules/workspace/services/transform';
import { NOTA_LINKS } from '@nota/core/utils/public-links';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';

import { syncWorkspaceAfterSignIn } from './sync-workspace';

const signupCode = /^\d{6}(?:\d{2})?$/;
const securityCode = /^\d{8}$/;

function CodeInput({
  value,
  onChange,
  disabled,
  signup = false,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled: boolean;
  signup?: boolean;
}) {
  const id = useId();
  const digits = signup ? '6 or 8 digits' : '8 digits';
  const invalid = value.length > 8 || /\D/.test(value);
  return (
    <div className={styles.authField}>
      <label htmlFor={id}>Email verification code</label>
      <input
        id={id}
        className={styles.emailCode}
        placeholder={digits}
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-hint` : undefined}
        disabled={disabled}
        value={value}
        onChange={event => onChange(event.target.value.replace(/[\s-]/g, ''))}
      />
      {invalid && (
        <span id={`${id}-hint`} className={styles.errorText}>
          Enter {digits}.
        </span>
      )}
    </div>
  );
}

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
type AdvancedView = 'overview' | 'passphrase' | 'key' | 'password';

function FirstPasswordForm({
  email,
  busy,
  onSave,
  onCancel,
}: {
  email: string;
  busy: boolean;
  onSave: (code: string, password: string) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  return (
    <div className={styles.panelCard}>
      <div>
        Code sent to {email}. Setting a password signs you out on all devices.
      </div>
      <CodeInput value={code} onChange={setCode} disabled={busy} />
      <label className={styles.authField}>
        New email password
        <input
          type="password"
          autoComplete="new-password"
          minLength={10}
          placeholder="At least 10 characters"
          disabled={busy}
          value={password}
          onChange={event => setPassword(event.target.value)}
        />
      </label>
      <div className={styles.row}>
        <Button
          disabled={busy || !securityCode.test(code) || password.length < 10}
          onClick={() => onSave(code, password)}
        >
          Set password
        </Button>
        <Button disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function SyncPassphraseForm({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (passphrase: string, confirmation: string) => void;
}) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  return (
    <div className={styles.stack}>
      <span className={styles.subtleNote}>
        Unlock notes with a passphrase separate from your sign-in password.
      </span>
      <input
        type="password"
        autoComplete="new-password"
        placeholder="New sync passphrase (at least 8 characters)"
        aria-label="New sync passphrase"
        disabled={busy}
        value={passphrase}
        onChange={e => setPassphrase(e.target.value)}
        className={styles.input}
      />
      <input
        type="password"
        autoComplete="new-password"
        placeholder="Confirm sync passphrase"
        aria-label="Confirm sync passphrase"
        disabled={busy}
        value={confirmation}
        onChange={e => setConfirmation(e.target.value)}
        className={styles.input}
      />
      <Button
        disabled={busy || !passphrase || !confirmation}
        onClick={() => onSave(passphrase, confirmation)}
      >
        Save passphrase
      </Button>
    </div>
  );
}

function isActivePanel(container: HTMLElement | null) {
  if (
    !container?.isConnected ||
    document.hidden ||
    container.closest('[hidden], [inert]')
  )
    return false;
  // Mobile settings stays mounted underneath the account dialog. SwipeDialog
  // appends each new dialog to the end of the document.
  if (!BUILD_CONFIG.isMobileEdition) return true;
  const dialogs = document.querySelectorAll('[role="dialog"]');
  return !dialogs.length || dialogs[dialogs.length - 1].contains(container);
}

export type NotaAccountActions = {
  busy: boolean;
  run: (action: (isCurrent: () => boolean) => Promise<void>) => void;
  activateSync: (isCurrent: () => boolean) => Promise<void>;
  advanced: boolean;
  addAndSync: boolean;
};

export const NotaAccountPanel = ({
  signInOnly = false,
  onReady,
  onConnected,
  redirect = false,
  children,
}: {
  signInOnly?: boolean;
  onReady?: (openedWorkspace: boolean) => void;
  onConnected?: (metadata: WorkspaceMetadata) => void | Promise<void>;
  redirect?: boolean;
  children?: (actions: NotaAccountActions) => ReactNode;
}) => {
  const notaSync = useService(NotaSyncService);
  // Global sign-in dialogs live outside the active workspace's React scope.
  const scopedWorkspace = useServiceOptional(WorkspaceService)?.workspace;
  const workspace = scopedWorkspace ?? window.currentWorkspace;
  const transform = useService(WorkspaceTransformService);
  const { jumpToPage } = useNavigateHelper();
  const accountUnlock = useLiveData(notaSync.accountUnlockEnabled$);
  const canEnableAccountUnlock = useLiveData(notaSync.canEnableAccountUnlock$);
  const status = useLiveData(notaSync.status$);
  const pendingAppleSignIn = useLiveData(notaSync.pendingDesktopAppleSignIn$);
  const user = useLiveData(notaSync.user$);
  const remoteWorkspaces = useLiveData(notaSync.remoteWorkspaces$);
  const serviceError = useLiveData(notaSync.error$);

  const providers = useLiveData(notaSync.providers$);
  const newRecoveryKey = useLiveData(notaSync.pendingRecoveryKey$);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [emailConsent, setEmailConsent] = useState(false);
  const needsEmailConsent =
    (authMode === 'register' || authMode === 'verify') && !emailConsent;
  const [code, setCode] = useState('');
  const [deleteStep, setDeleteStep] = useState<'warning' | 'confirm' | null>(
    null
  );
  const [deleteCode, setDeleteCode] = useState('');
  const isCodeStep = authMode === 'verify' || authMode === 'reset';
  const isReset = authMode === 'forgot' || authMode === 'reset';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();
  const titleId = useId();
  const policyNoticeId = useId();
  const appleNoticeId = useId();

  const [passphrase, setPassphrase] = useState('');
  const [useRecoveryKey, setUseRecoveryKey] = useState(false);
  const [showBackupUnlock, setShowBackupUnlock] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);

  const [advancedView, setAdvancedView] = useState<AdvancedView | null>(null);
  const showAdvanced = advancedView !== null;
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [pending, setPending] = useState(false);
  const [openingWorkspace, setOpeningWorkspace] = useState(false);
  const busy = pending || (status === 'connecting' && !serviceError);
  const [localError, setLocalError] = useState<string | null>(null);

  const lifecycle = useRef(0);
  useEffect(() => {
    const lifecycleRef = lifecycle;
    lifecycleRef.current++;
    return () => {
      lifecycleRef.current++;
    };
  }, [scopedWorkspace?.id]);

  const notified = useRef(false);
  const pairingUser = useRef<string | undefined>(undefined);
  const approvalPanel = useRef<HTMLDivElement>(null);
  const waitingForApproval =
    status === 'signed-in-locked' && !accountUnlock && providers?.accountUnlock;

  const addAndSync =
    canEnableAccountUnlock &&
    workspace?.flavour === 'local' &&
    !remoteWorkspaces.length &&
    !redirect;
  const activateSync = async (isCurrent: () => boolean) => {
    const owner = notaSync.user$.value?.id;
    const active = () =>
      isCurrent() &&
      (scopedWorkspace ?? window.currentWorkspace) === workspace &&
      !!owner &&
      notaSync.user$.value?.id === owner &&
      notaSync.status$.value === 'unlocked';
    if (!active() || redirect) return;
    setOpeningWorkspace(true);
    const metadata = await syncWorkspaceAfterSignIn(
      notaSync,
      workspace,
      transform,
      active
    );
    if (!metadata || !active()) return;
    await onConnected?.(metadata);
    if (!active()) return;
    jumpToPage(metadata.id, 'home', RouteLogic.REPLACE);
    if (onReady) {
      notified.current = true;
      onReady(true);
    }
  };

  const run: NotaAccountActions['run'] = action => {
    if (busy) return;
    const current = lifecycle.current;
    const isCurrent = () => current === lifecycle.current;
    setPending(true);
    setLocalError(null);
    setStatusMessage(null);
    action(isCurrent)
      .catch(error => {
        if (!isCurrent()) return;
        setLocalError(
          error instanceof Error
            ? error.message
            : 'Nota Sync action failed. Your local notes remain safe.'
        );
      })
      .finally(() => {
        if (isCurrent()) {
          setPending(false);
          setOpeningWorkspace(false);
        }
      });
  };

  const retrySync = () => {
    // The locked card itself disappears as soon as the key is available.
    const container = approvalPanel.current?.parentElement ?? null;
    run(async isCurrent => {
      const owner = notaSync.user$.value?.id;
      const active = () =>
        isCurrent() &&
        owner === notaSync.user$.value?.id &&
        isActivePanel(container);
      await notaSync.retryAccountSync();
      if (!active()) return;
      if (
        notaSync.status$.value === 'signed-in-locked' &&
        !notaSync.providers$.value?.accountUnlock
      ) {
        setStatusMessage(
          'Automatic sync is unavailable. Try again later or use Recovery options.'
        );
        return;
      }
      // Only first-time setup includes consent to copy the current workspace.
      if (
        status === 'signed-in-needs-setup' ||
        notaSync.remoteWorkspaces$.value.length
      ) {
        await activateSync(active);
      }
    });
  };
  const resumeApprovedSync = useEffectEvent(retrySync);

  useEffect(() => {
    if (
      status === 'signed-in-locked' &&
      (showBackupUnlock || deleteStep || busy)
    ) {
      return notaSync.pauseApprovalChecks();
    }
    return;
  }, [notaSync, status, showBackupUnlock, deleteStep, busy]);

  useEffect(() => {
    if (!waitingForApproval || !user || busy || showBackupUnlock || deleteStep)
      return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        check().catch(() => {
          if (!signal.aborted) schedule();
        });
      }, 10000);
    };
    const check = async () => {
      const panel = approvalPanel.current;
      if (isActivePanel(panel)) {
        const approved = await notaSync.hasAccountUnlock(signal);
        if (signal.aborted) return;
        if (
          approved &&
          isActivePanel(panel) &&
          notaSync.user$.value?.id === user.id &&
          notaSync.status$.value === 'signed-in-locked'
        ) {
          resumeApprovedSync();
          return;
        }
      }
      schedule();
    };
    schedule();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [waitingForApproval, user, busy, showBackupUnlock, deleteStep, notaSync]);

  const activatePairedWorkspace = useEffectEvent(() => run(activateSync));
  useEffect(() => {
    if (!user || status !== 'unlocked') {
      notified.current = false;
      return;
    }
    // Only the panel that displayed the QR should open the paired workspace.
    const paired = pairingUser.current === user.id;
    pairingUser.current = undefined;
    setShowBackupUnlock(false);
    if (pending || newRecoveryKey) return;
    if (paired && notaSync.remoteWorkspaces$.value.length) {
      activatePairedWorkspace();
      return;
    }
    if (onReady && !notified.current && !localError) {
      notified.current = true;
      onReady(false);
    }
  }, [user, status, onReady, pending, localError, newRecoveryKey, notaSync]);

  const switchMode = (mode: AuthMode) => {
    setAuthMode(mode);
    setEmailConsent(false);
    setPassword('');
    setShowPassword(false);
    setCode('');
    setLocalError(null);
    setStatusMessage(null);
    notaSync.error$.next(null);
  };

  useEffect(() => {
    // Another open account or sync panel can complete sign-in on this device.
    pairingUser.current = undefined;
    setLocalError(null);
    if (user?.id) {
      setStatusMessage(null);
      setEmail('');
    } else {
      setUseRecoveryKey(false);
    }
    setAuthMode('login');
    setEmailConsent(false);
    setPassword('');
    setShowPassword(false);
    setCode('');
    setDeleteCode('');
    setDeleteStep(null);
    setShowBackupUnlock(false);
    setAdvancedView(null);
    setRecoveryKeyInput('');
    setPassphrase('');
  }, [user?.id]);

  useEffect(() => setCopiedRecoveryKey(false), [newRecoveryKey]);

  const handleEmailAuth = (resend = false) =>
    run(async isCurrent => {
      if (authMode === 'forgot' || (authMode === 'reset' && resend)) {
        await notaSync.requestPasswordReset(email);
        if (isCurrent()) {
          setCode('');
          setAuthMode('reset');
          if (resend) setStatusMessage('Check your inbox for a new code.');
        }
        return;
      }
      if (authMode === 'reset') {
        await notaSync.resetPassword(email, code, password);
        if (!isCurrent()) return;
        switchMode('login');
        setStatusMessage('Password changed. Sign in with your new password.');
        return;
      }
      if (authMode === 'register' || authMode === 'verify') {
        if (!emailConsent) return;
        const result = await notaSync.registerWithEmail({
          privacyPolicyAccepted: emailConsent,
          email,
          password,
          ...(authMode === 'verify' && !resend
            ? { verificationCode: code }
            : {}),
        });
        if (!isCurrent()) return;
        if (result.verificationRequired) {
          setAuthMode('verify');
          setCode('');
          if (resend) setStatusMessage('Check your inbox for a new code.');
          return;
        }
      } else {
        await notaSync.loginWithEmail({ email, password });
        if (!isCurrent()) return;
      }
      switchMode('login');
      setUseRecoveryKey(false);
      await activateSync(isCurrent);
    });

  const handleProviderSignIn = (provider: 'Apple' | 'Google') =>
    run(async isCurrent => {
      // Provider buttons share a policy notice independent of email signup.
      const result =
        provider === 'Apple'
          ? await notaSync.signInWithApple(true)
          : await notaSync.signInWithGoogle(true);
      if (!isCurrent() || result === 'cancelled') return;
      if (result === 'privacy-policy-required') {
        throw new Error(
          `Could not confirm ${provider} sign-in. Please try again.`
        );
      }
      switchMode('login');
      setUseRecoveryKey(true);
      await activateSync(isCurrent);
    });

  const handleUnlock = () =>
    run(async isCurrent => {
      if (useRecoveryKey) {
        await notaSync.unlockWithRecoveryKey(recoveryKeyInput);
        if (isCurrent()) setRecoveryKeyInput('');
      } else {
        await notaSync.unlockWithPassphrase(passphrase);
        if (isCurrent()) setPassphrase('');
      }
      if (notaSync.remoteWorkspaces$.value.length)
        await activateSync(isCurrent);
    });

  const toggleAdvanced = (view: AdvancedView) => {
    setAdvancedView(advancedView === view ? 'overview' : view);
    setLocalError(null);
    setStatusMessage(null);
  };

  const handleChangePassphrase = (
    nextPassphrase: string,
    confirmation: string
  ) =>
    run(async isCurrent => {
      if (nextPassphrase.length < 8) {
        throw new Error('New passphrase must be at least 8 characters.');
      }
      if (nextPassphrase !== confirmation) {
        throw new Error('New passphrases do not match.');
      }
      await notaSync.changePassphrase(nextPassphrase);
      if (!isCurrent()) return;
      setAdvancedView('overview');
      setStatusMessage('Sync passphrase updated.');
    });

  const handleRegenerateRecoveryKey = () =>
    run(async isCurrent => {
      await notaSync.regenerateRecoveryKey();
      if (!isCurrent()) return;
      setAdvancedView('overview');
    });

  const handleCopyRecoveryKey = () =>
    run(async isCurrent => {
      if (!newRecoveryKey) return;
      try {
        await navigator.clipboard.writeText(newRecoveryKey);
        if (isCurrent()) setCopiedRecoveryKey(true);
      } catch {
        throw new Error('Copy failed. Please copy the recovery key manually.');
      }
    });

  const errorMessage = localError ?? serviceError;
  const restoringAccount = status === 'signed-out' && !!user;
  const signedOut =
    !user && (status === 'signed-out' || status === 'connecting');
  const isEntry = authMode === 'login' || authMode === 'register';
  const showGoogle = isEntry && providers?.googleOAuth === true;
  const showApple = isEntry && canSignInWithApple(providers);
  const showOAuth = showGoogle || showApple;
  const showEmail = providers?.emailPassword !== false;
  const canSubmit =
    !busy &&
    !needsEmailConsent &&
    !!email.trim() &&
    (authMode === 'forgot' ||
      (authMode === 'login' ? !!password : password.length >= 10)) &&
    (!isCodeStep ||
      (authMode === 'verify' ? signupCode : securityCode).test(code));
  const title = {
    login: 'Sign in to Nota',
    register: 'Create account',
    verify: 'Check your email',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }[authMode];
  const privacyLink = (
    <a href={NOTA_LINKS.privacy} target="_blank" rel="noreferrer">
      Privacy Policy
    </a>
  );

  return (
    <>
      {restoringAccount && (
        <p role="status" className={styles.statusText}>
          Opening your account…
        </p>
      )}
      {busy && (openingWorkspace || (status === 'connecting' && user)) && (
        <p role="status" className={styles.statusText}>
          Syncing your notes…
        </p>
      )}
      {signedOut ? (
        <section
          className={styles.authPanel}
          aria-labelledby={titleId}
          aria-busy={busy}
        >
          <header className={styles.authHeader}>
            <h3 className={styles.authTitle} id={titleId}>
              {title}
            </h3>
            {isEntry && (showOAuth || showEmail) && (
              <p className={styles.authCaption}>
                {workspace?.flavour === 'local' && !redirect
                  ? 'If your account is empty, Nota syncs a copy of this workspace across devices.'
                  : 'Sign in with the same account on each device to open your synced notes.'}
              </p>
            )}
            {isCodeStep && (
              <p className={styles.authCaption}>
                Check <strong>{email.trim()}</strong>. Codes expire in 10
                minutes.
              </p>
            )}
          </header>
          {statusMessage ? (
            <div role="status" className={styles.statusText}>
              {statusMessage}
            </div>
          ) : null}
          {pendingAppleSignIn && (
            <div className={styles.fieldHeader}>
              <span role="status" className={styles.subtleNote}>
                Waiting for Apple in your browser…
              </span>
              <button
                type="button"
                className={styles.authLink}
                onClick={pendingAppleSignIn.cancel}
              >
                Cancel Apple sign-in
              </button>
            </div>
          )}
          {showApple && (
            <button
              className={styles.appleLogin}
              type="button"
              disabled={busy}
              aria-describedby={`${policyNoticeId} ${appleNoticeId}`}
              onClick={() => handleProviderSignIn('Apple')}
            >
              <AppleIcon aria-hidden width={20} height={20} />
              Sign in with Apple
            </button>
          )}
          {showGoogle && (
            <button
              className={styles.googleLogin}
              type="button"
              disabled={busy}
              aria-describedby={policyNoticeId}
              onClick={() => handleProviderSignIn('Google')}
            >
              <GoogleIcon aria-hidden width={18} height={18} />
              Continue with Google
            </button>
          )}
          {showOAuth && (
            <div>
              <p id={policyNoticeId} className={styles.policyNotice}>
                By continuing, you accept the {privacyLink}.
              </p>
              {showApple && (
                <p id={appleNoticeId} className={styles.appleNotice}>
                  Hide My Email can create a separate Nota account. To open
                  existing notes, use your original sign-in method.
                </p>
              )}
            </div>
          )}
          {showOAuth && showEmail ? (
            <div className={styles.authDivider}>or</div>
          ) : null}
          {showEmail ? (
            <form
              className={styles.authForm}
              onSubmit={event => {
                event.preventDefault();
                if (canSubmit) handleEmailAuth();
              }}
            >
              {isCodeStep ? (
                <CodeInput
                  value={code}
                  onChange={setCode}
                  disabled={busy}
                  signup={authMode === 'verify'}
                />
              ) : (
                <label className={styles.authField}>
                  Email address
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    required
                    value={email}
                    disabled={busy}
                    onChange={e => setEmail(e.target.value)}
                    className={styles.input}
                  />
                </label>
              )}
              {authMode !== 'forgot' && authMode !== 'verify' ? (
                <div className={styles.authField}>
                  <div className={styles.fieldHeader}>
                    <label htmlFor={passwordId}>
                      {authMode === 'reset' ? 'New password' : 'Password'}
                    </label>
                    {authMode === 'login' && providers?.passwordReset ? (
                      <button
                        className={styles.authLink}
                        type="button"
                        disabled={busy}
                        onClick={() => switchMode('forgot')}
                      >
                        Forgot password?
                      </button>
                    ) : null}
                  </div>
                  <div className={styles.passwordField}>
                    <input
                      id={passwordId}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        authMode === 'login'
                          ? 'current-password'
                          : 'new-password'
                      }
                      placeholder={
                        authMode === 'login'
                          ? undefined
                          : 'At least 10 characters'
                      }
                      minLength={authMode === 'login' ? undefined : 10}
                      required
                      value={password}
                      disabled={busy}
                      onChange={e => setPassword(e.target.value)}
                      className={styles.input}
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      disabled={busy}
                      onClick={() => setShowPassword(visible => !visible)}
                    >
                      {showPassword ? (
                        <EyeSlashIcon aria-hidden size={18} />
                      ) : (
                        <EyeIcon aria-hidden size={18} />
                      )}
                    </button>
                  </div>
                </div>
              ) : null}
              {authMode === 'register' && (
                <label className={styles.privacyConsent}>
                  <input
                    type="checkbox"
                    required
                    checked={emailConsent}
                    disabled={busy}
                    onChange={event => setEmailConsent(event.target.checked)}
                  />
                  <span>I accept the {privacyLink}.</span>
                </label>
              )}
              {isReset ? (
                <div className={styles.subtleNote}>
                  Older private vaults may need your original password, sync
                  passphrase or recovery key.
                </div>
              ) : null}
              <button
                type="submit"
                className={styles.emailLogin}
                disabled={!canSubmit}
              >
                {
                  {
                    login: 'Sign in',
                    register: providers?.emailVerification
                      ? 'Send verification code'
                      : 'Create account',
                    verify: 'Verify and create account',
                    forgot: 'Send reset code',
                    reset: 'Set new password',
                  }[authMode]
                }
              </button>
            </form>
          ) : null}
          {!showOAuth && !showEmail ? (
            <div role="status">
              Sign-in unavailable. You can still work offline.
            </div>
          ) : null}
          {errorMessage ? (
            <div role="alert" className={styles.errorText}>
              {errorMessage}
            </div>
          ) : null}
          {busy ? (
            <div role="status" className={styles.statusText}>
              Connecting…
            </div>
          ) : null}
          <div className={styles.authFooter}>
            {isEntry && showEmail ? (
              <button
                type="button"
                className={styles.authLink}
                disabled={busy}
                onClick={() =>
                  switchMode(authMode === 'login' ? 'register' : 'login')
                }
              >
                {authMode === 'login' ? 'Create account' : 'Sign in'}
              </button>
            ) : null}
            {isCodeStep ? (
              <button
                type="button"
                className={styles.authLink}
                disabled={busy}
                onClick={() => handleEmailAuth(true)}
              >
                Resend code
              </button>
            ) : null}
            {!isEntry ? (
              <button
                type="button"
                className={styles.authLink}
                disabled={busy}
                onClick={() => switchMode('login')}
              >
                Back to sign in
              </button>
            ) : null}
          </div>
          {isEntry && (showOAuth || authMode === 'register') && (
            <p className={styles.policyNotice}>
              For new accounts, Nota Cloud can decrypt and recover notes.
            </p>
          )}
        </section>
      ) : null}

      {(status === 'signed-in-needs-setup' || status === 'signed-in-locked') &&
      !newRecoveryKey ? (
        <div className={styles.panelCard} ref={approvalPanel}>
          {waitingForApproval ? (
            <div role="status">
              <strong className={styles.planTitle}>
                {showBackupUnlock
                  ? 'Device approval paused'
                  : 'Unlock your notes'}
              </strong>
              <p className={styles.subtleNote}>
                {showBackupUnlock
                  ? 'Close recovery options to resume.'
                  : 'On the device where your notes open, go to Profile → Add a device.'}
              </p>
            </div>
          ) : (
            <strong className={styles.planTitle}>Sync interrupted</strong>
          )}
          <div className={styles.row}>
            {!waitingForApproval && (
              <Button variant="primary" disabled={busy} onClick={retrySync}>
                Retry sync
              </Button>
            )}
            {status === 'signed-in-locked' ? (
              <Button
                disabled={busy}
                aria-expanded={showBackupUnlock}
                onClick={() => {
                  setStatusMessage(null);
                  setDeleteStep(null);
                  setDeleteCode('');
                  setShowBackupUnlock(show => !show);
                }}
              >
                {showBackupUnlock
                  ? 'Hide recovery options'
                  : 'Recovery options'}
              </Button>
            ) : null}
            <Button
              disabled={busy}
              onClick={() => run(() => notaSync.signOut())}
            >
              Sign out
            </Button>
          </div>
        </div>
      ) : null}

      {newRecoveryKey ? (
        <div
          className={styles.panelCard}
          role="region"
          aria-label="Recovery key"
        >
          <strong className={styles.planTitle}>Save your recovery key</strong>
          <div className={styles.subtleNote}>
            Keep this key safe. It unlocks your synced notes.
          </div>
          <code
            data-testid="nota-sync-recovery-key"
            className={styles.recoveryCode}
          >
            {newRecoveryKey}
          </code>
          <div className={styles.row}>
            <Button onClick={handleCopyRecoveryKey}>
              {copiedRecoveryKey ? 'Copied!' : 'Copy recovery key'}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => run(() => notaSync.confirmRecoveryKey())}
            >
              I saved it
            </Button>
          </div>
        </div>
      ) : null}

      {signInOnly && status === 'unlocked' && localError && !newRecoveryKey ? (
        <Button disabled={busy} onClick={() => run(activateSync)}>
          Retry sync
        </Button>
      ) : null}

      {status === 'signed-in-locked' && showBackupUnlock ? (
        <div className={styles.panelCard}>
          <strong className={styles.planTitle}>Unlock encrypted sync</strong>
          <div className={styles.subtleNote}>
            {accountUnlock
              ? 'Use your sync passphrase, original password or recovery key.'
              : 'Your private vault needs its original password, sync passphrase or recovery key.'}
          </div>
          <DevicePairing
            key={user?.id}
            sync={notaSync}
            receiving
            busy={busy}
            onReceivingChange={open => {
              pairingUser.current = open ? user?.id : undefined;
            }}
          />
          {useRecoveryKey ? (
            <input
              type="password"
              autoComplete="off"
              placeholder="NOTA-XXXX-XXXX-..."
              aria-label="Recovery key"
              value={recoveryKeyInput}
              onChange={e => setRecoveryKeyInput(e.target.value)}
              className={styles.input}
            />
          ) : (
            <input
              type="password"
              placeholder="Enter password or sync passphrase"
              aria-label="Sync passphrase"
              value={passphrase}
              onChange={e => setPassphrase(e.target.value)}
              className={styles.input}
            />
          )}
          <div className={styles.row}>
            <Button
              variant="primary"
              disabled={
                busy ||
                (useRecoveryKey ? !recoveryKeyInput.trim() : !passphrase)
              }
              onClick={handleUnlock}
            >
              Unlock sync
            </Button>
            <Button
              disabled={busy}
              onClick={() => setUseRecoveryKey(prev => !prev)}
            >
              {useRecoveryKey
                ? 'Use passphrase instead'
                : 'Use recovery key instead'}
            </Button>
          </div>
        </div>
      ) : null}

      {!signInOnly && user && !restoringAccount && !newRecoveryKey && (
        <NotaSyncPlan key={user.id} busy={busy} />
      )}

      {!signInOnly && status === 'unlocked' && !newRecoveryKey ? (
        <>
          {children?.({
            busy,
            run,
            activateSync,
            advanced: showAdvanced,
            addAndSync,
          })}

          {workspace?.flavour === 'local' &&
          remoteWorkspaces.length > 0 &&
          !redirect ? (
            <SettingRow
              name="Local workspace"
              desc="This workspace stays on this device."
            >
              <Button disabled={busy} onClick={() => run(activateSync)}>
                Open synced notes
              </Button>
            </SettingRow>
          ) : null}

          {canEnableAccountUnlock ? (
            <SettingRow
              name="Sync on other devices"
              desc={
                addAndSync
                  ? 'Sync a copy across devices. This allows Nota Cloud to decrypt and recover your notes.'
                  : 'Automatic sync allows Nota Cloud to decrypt and recover your notes.'
              }
            >
              <Button
                disabled={busy}
                onClick={() =>
                  run(async isCurrent => {
                    await notaSync.enableAccountUnlock();
                    if (addAndSync) await activateSync(isCurrent);
                    if (isCurrent())
                      setStatusMessage(
                        'Approved. Open Nota on your other device.'
                      );
                  })
                }
              >
                {addAndSync ? 'Sync and add a device' : 'Add a device'}
              </Button>
            </SettingRow>
          ) : null}

          <SettingRow
            name="Account"
            desc={
              accountUnlock && !workspace
                ? 'Sign in with this account on another device to open your synced notes.'
                : undefined
            }
          >
            <div className={styles.row}>
              <Button
                disabled={busy}
                aria-expanded={showAdvanced}
                onClick={() =>
                  setAdvancedView(showAdvanced ? null : 'overview')
                }
              >
                {showAdvanced ? 'Hide advanced' : 'Advanced'}
              </Button>
              {showAdvanced && !accountUnlock ? (
                <Button
                  disabled={busy}
                  onClick={() => run(() => notaSync.lock())}
                >
                  Lock
                </Button>
              ) : null}
              <Button
                disabled={busy}
                onClick={() => run(() => notaSync.signOut())}
              >
                Sign out
              </Button>
            </div>
          </SettingRow>

          {showAdvanced ? (
            <div className={styles.panelCard}>
              {user?.canAddPassword && providers?.passwordReset ? (
                advancedView === 'password' ? (
                  <FirstPasswordForm
                    key={user.id}
                    email={user.email}
                    busy={busy}
                    onCancel={() => setAdvancedView('overview')}
                    onSave={(code, password) =>
                      run(async isCurrent => {
                        await notaSync.resetPassword(
                          user.email,
                          code,
                          password
                        );
                        if (notaSync.user$.value?.id === user.id)
                          await notaSync.signOut();
                        if (isCurrent())
                          setStatusMessage(
                            'Password set. Sign in with your email and new password.'
                          );
                      })
                    }
                  />
                ) : (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      run(async isCurrent => {
                        await notaSync.requestFirstPasswordCode();
                        if (isCurrent() && notaSync.user$.value?.id === user.id)
                          setAdvancedView('password');
                      })
                    }
                  >
                    Add email sign-in
                  </Button>
                )
              ) : null}
              <DevicePairing
                key={user?.id}
                sync={notaSync}
                receiving={false}
                busy={busy}
              />
              <strong className={styles.planTitle}>
                {accountUnlock
                  ? 'Optional recovery methods'
                  : 'Ways to unlock notes'}
              </strong>
              <div className={styles.row}>
                <Button
                  disabled={busy}
                  aria-expanded={advancedView === 'passphrase'}
                  onClick={() => toggleAdvanced('passphrase')}
                >
                  Sync passphrase
                </Button>
                <Button
                  disabled={busy}
                  aria-expanded={advancedView === 'key'}
                  onClick={() => toggleAdvanced('key')}
                >
                  Recovery key
                </Button>
              </div>
              {advancedView === 'passphrase' && (
                <SyncPassphraseForm
                  busy={busy}
                  onSave={handleChangePassphrase}
                />
              )}
              {advancedView === 'key' && (
                <div className={styles.stack}>
                  <span className={styles.subtleNote}>
                    Save a key offline to unlock your notes. A new key replaces
                    your previous key.
                  </span>
                  <Button disabled={busy} onClick={handleRegenerateRecoveryKey}>
                    Generate new recovery key
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </>
      ) : null}

      {!signInOnly &&
      providers?.accountDeletion &&
      user &&
      !newRecoveryKey &&
      (showAdvanced ||
        showBackupUnlock ||
        status === 'signed-in-needs-setup') ? (
        <div className={styles.panelCard}>
          {deleteStep ? (
            <>
              <strong className={styles.planTitle}>Delete {user.email}?</strong>
              <div className={styles.subtleNote}>
                This permanently deletes your account, synced notes and cloud
                files. Local notes and files in Google Drive stay in place.
                Export a backup first.
              </div>
              {deleteStep === 'confirm' ? (
                <>
                  <div className={styles.subtleNote}>
                    Code sent to {user.email}. Expires in 10 minutes.
                  </div>
                  <CodeInput
                    value={deleteCode}
                    onChange={setDeleteCode}
                    disabled={busy}
                  />
                  <div>
                    <Button
                      variant="error"
                      disabled={busy || !securityCode.test(deleteCode)}
                      onClick={() =>
                        run(async isCurrent => {
                          await notaSync.deleteAccount(deleteCode);
                          if (!isCurrent()) return;
                          switchMode('login');
                          setEmail('');
                          setStatusMessage(
                            'Account deleted. Local notes kept.'
                          );
                        })
                      }
                    >
                      Permanently delete account
                    </Button>
                  </div>
                </>
              ) : null}
              <div className={styles.row}>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async isCurrent => {
                      await notaSync.requestDeletionCode();
                      if (isCurrent()) {
                        setDeleteStep('confirm');
                        setDeleteCode('');
                      }
                    })
                  }
                >
                  {deleteStep === 'confirm'
                    ? 'Resend code'
                    : 'Send deletion code'}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    setDeleteStep(null);
                    setDeleteCode('');
                    setStatusMessage(null);
                    setLocalError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <div>
              <Button disabled={busy} onClick={() => setDeleteStep('warning')}>
                Delete account
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {!signedOut && busy && !openingWorkspace && status !== 'connecting' ? (
        <p role="status" className={styles.statusText}>
          Working…
        </p>
      ) : null}
      {!signedOut && statusMessage ? (
        <p role="status" className={styles.statusText}>
          {statusMessage}
        </p>
      ) : null}
      {!signedOut && errorMessage ? (
        <p role="alert" className={styles.errorText}>
          {errorMessage}
        </p>
      ) : null}
    </>
  );
};
