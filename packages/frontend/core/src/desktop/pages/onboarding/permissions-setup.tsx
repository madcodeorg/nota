import { DesktopApiService } from '@nota/core/modules/desktop-api';
import { presentLocalCalendarPermission } from '@nota/core/modules/integration/local-calendar-permission';
import type { LocalCalendarStatus } from '@nota/core/modules/integration/type';
import type { MeetingPermissionReport } from '@nota/core/modules/media/services/meeting-settings';
import { useServiceOptional } from '@nota/infra';
import { useCallback, useEffect, useMemo, useState } from 'react';

import * as styles from './nota-welcome.css';

type PermissionTarget = 'microphone' | 'systemAudio';

const calendarBridgeMissing: LocalCalendarStatus = {
  available: false,
  authorized: false,
  reason: 'Desktop calendar bridge is unavailable.',
  status: 'unsupported',
  supported: false,
};

function permissionLabel(status: string | undefined) {
  if (!status) return 'Not checked';
  return status.replaceAll('-', ' ');
}

function recordingMessage(report: MeetingPermissionReport) {
  if (report.ready) {
    return report.systemAudioAccessSource === 'platform-compatibility' &&
      report.statuses.systemAudio === 'unknown'
      ? 'Microphone access is ready. System audio is checked when recording starts.'
      : 'Recording access is ready on this device.';
  }
  if (report.runtime.available === false) {
    return (
      report.runtime.reason ??
      'Meeting recording is not available in this build.'
    );
  }
  return (
    report.reasons.microphone ??
    report.reasons.systemAudio ??
    'Recording needs additional permissions.'
  );
}

export function NotaPermissionsSetup({
  onContinue,
  onSkip,
}: {
  onContinue: () => void;
  onSkip: () => void;
}) {
  // Talks to the desktop bridge directly so this step also runs in the
  // first-launch window, before any workspace services exist.
  const handler = useServiceOptional(DesktopApiService)?.handler;
  const [calendarStatus, setCalendarStatus] =
    useState<LocalCalendarStatus | null>(null);
  const calendarPermission = useMemo(
    () => presentLocalCalendarPermission(calendarStatus),
    [calendarStatus]
  );
  const [report, setReport] = useState<MeetingPermissionReport>();
  const [busy, setBusy] = useState<
    PermissionTarget | 'check' | 'calendar' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const isWindows = globalThis.environment?.isWindows === true;
  const isMacOs = globalThis.environment?.isMacOs === true;
  const isLinux = globalThis.environment?.isLinux === true;
  // Windows and Linux verify system audio when a recording starts.
  const checksOnStart = isWindows || isLinux;
  const systemAudioLabel =
    report?.runtime.available === false
      ? 'Unavailable'
      : checksOnStart &&
          report?.systemAudioAccessSource === 'platform-compatibility' &&
          report.statuses.systemAudio === 'unknown'
        ? 'Checked on start'
        : permissionLabel(report?.statuses.systemAudio);

  useEffect(() => {
    if (!handler) {
      setCalendarStatus(calendarBridgeMissing);
      return;
    }
    handler.calendar
      .getLocalCalendarStatus()
      .then(setCalendarStatus)
      .catch(() => undefined);
  }, [handler]);

  const check = useCallback(async () => {
    setBusy('check');
    setError(null);
    try {
      const next = await handler?.recording.checkMeetingPermissions({
        probeSystemAudio: true,
      });
      if (next) setReport(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(null);
    }
  }, [handler]);

  const request = useCallback(
    async (target: PermissionTarget) => {
      setBusy(target);
      setError(null);
      try {
        await handler?.recording.askForMeetingPermission(target);
        const next = await handler?.recording.checkMeetingPermissions({
          probeSystemAudio: target === 'systemAudio',
        });
        if (next) setReport(next);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        setBusy(null);
      }
    },
    [handler]
  );

  const connectCalendar = useCallback(async () => {
    setBusy('calendar');
    setError(null);
    try {
      if (!handler) {
        setCalendarStatus(calendarBridgeMissing);
        return;
      }
      if (calendarPermission.action === 'open-settings') {
        await handler.calendar.showLocalCalendarPermissionSetting();
      } else {
        const next = await handler.calendar.requestLocalCalendarAccess();
        setCalendarStatus(next);
        const nextPermission = presentLocalCalendarPermission(next);
        if (
          nextPermission.action === 'open-settings' ||
          nextPermission.action === 'request-full-access'
        ) {
          await handler.calendar.showLocalCalendarPermissionSetting();
        }
      }
      setCalendarStatus(await handler.calendar.getLocalCalendarStatus());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(null);
    }
  }, [handler, calendarPermission.action]);

  const calendarAction = calendarPermission.action;

  return (
    <section aria-label="Recording and calendar permissions">
      <div className={styles.box}>
        <section className={styles.choice}>
          <h3 className={styles.choiceTitle}>Meetings</h3>
          <div className={styles.permissionGrid}>
            <div>
              <strong>Microphone</strong>
              <span className={styles.permissionStatus}>
                {permissionLabel(report?.statuses.microphone)}
              </span>
            </div>
            <div>
              <strong>System audio</strong>
              <span className={styles.permissionStatus}>
                {systemAudioLabel}
              </span>
            </div>
          </div>
          <p className={styles.detail} role="status">
            {report
              ? recordingMessage(report)
              : checksOnStart
                ? 'Nota checks system audio when recording starts.'
                : 'Nota checks access only on request.'}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              disabled={busy !== null}
              onClick={() => {
                check().catch(console.error);
              }}
            >
              {busy === 'check' ? 'Checking…' : 'Check access'}
            </button>
            {isMacOs ? (
              <>
                <button
                  type="button"
                  className={styles.subtle}
                  disabled={busy !== null}
                  onClick={() => {
                    request('microphone').catch(console.error);
                  }}
                >
                  Allow microphone
                </button>
                <button
                  type="button"
                  className={styles.subtle}
                  disabled={busy !== null}
                  onClick={() => {
                    request('systemAudio').catch(console.error);
                  }}
                >
                  Allow system audio
                </button>
              </>
            ) : null}
          </div>
          {!isMacOs ? (
            <p className={styles.detail}>
              {isWindows
                ? 'Manage recording access in Windows privacy settings.'
                : isLinux
                  ? 'Nota records your default output through PipeWire or PulseAudio.'
                  : 'Recording access is checked when a meeting starts.'}
            </p>
          ) : null}
        </section>

        <section className={styles.choice}>
          <h3 className={styles.choiceTitle}>Calendar</h3>
          <p className={styles.detail} role="status">
            {calendarPermission.description}
          </p>
          {calendarAction ? (
            <button
              type="button"
              className={styles.button}
              disabled={busy !== null}
              onClick={() => {
                connectCalendar().catch(console.error);
              }}
            >
              {busy === 'calendar'
                ? 'Checking…'
                : (calendarPermission.actionLabel ?? 'Connect calendar')}
            </button>
          ) : null}
        </section>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.bottom}>
        <button
          type="button"
          className={styles.subtle}
          disabled={busy !== null}
          onClick={onSkip}
        >
          Skip for now
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={busy !== null}
          onClick={onContinue}
        >
          Continue <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
