import {
  AiIcon,
  MicrophoneIcon,
  NewPageIcon,
  PausePanelIcon,
  PlayIcon,
  StopIcon,
  TodayIcon,
} from '@blocksuite/icons/rc';
import { Button, notify } from '@nota/component';
import { Page, PageHeader } from '@nota/core/mobile/components';
import { useTabletShell } from '@nota/core/mobile/hooks/use-tablet-layout';
import {
  appendMarkdownToTodayJournal,
  getMobileAIApiKey,
  readMobileAISettings,
  runMobileAIChat,
  saveMarkdownAsNewNote,
  transcribeAudioWithProvider,
} from '@nota/core/mobile/modules/mobile-ai';
import { DocsService } from '@nota/core/modules/doc';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { JournalService } from '@nota/core/modules/journal';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import { countFeature } from '@nota/track';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { formatMeetingDuration, formatMeetingNoteMarkdown } from './markdown';
import * as styles from './styles.css';

type RecordingStatus = 'idle' | 'recording' | 'paused' | 'stopped';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export const Component = () => {
  const { isTablet } = useTabletShell();
  const workspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const journalService = useService(JournalService);
  const workbench = useService(WorkbenchService).workbench;
  const featureFlagService = useServiceOptional(FeatureFlagService);
  const enableMobileMeetings = Boolean(
    useLiveData(featureFlagService?.flags.enable_mobile_meetings.$)
  );

  useEffect(() => {
    if (!enableMobileMeetings) {
      workbench.open('/home');
    }
  }, [enableMobileMeetings, workbench]);

  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [summary, setSummary] = useState('');
  const [startedAt, setStartedAt] = useState<Date>(() => new Date());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    'transcribe' | 'summarize' | 'save-note' | 'save-journal' | null
  >(null);

  const recordingSessionRef = useRef<symbol | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechRef = useRef<SpeechRecognitionInstance | null>(null);
  const timerRef = useRef<number | null>(null);

  const cleanupMedia = useCallback(() => {
    recordingSessionRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      speechRef.current?.stop();
    } catch {
      speechRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach(track => track.stop());
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => cleanupMedia, [cleanupMedia, enableMobileMeetings]);

  const startTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    timerRef.current = window.setInterval(() => {
      setElapsedMs(prev => prev + 1000);
    }, 1000);
  }, []);

  const startSpeechRecognition = useCallback(() => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) return;
    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      recognition.onresult = event => {
        if (speechRef.current !== recognition) return;
        let finalText = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const chunk = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += `${chunk} `;
          } else {
            interim += chunk;
          }
        }
        if (finalText.trim()) {
          setTranscript(prev =>
            prev ? `${prev.trim()}\n${finalText.trim()}` : finalText.trim()
          );
        }
        setInterimTranscript(interim.trim());
      };
      recognition.onerror = () => {
        if (speechRef.current === recognition) setInterimTranscript('');
      };
      recognition.onend = () => {
        if (speechRef.current === recognition) speechRef.current = null;
      };
      speechRef.current = recognition;
      recognition.start();
    } catch {
      // Speech recognition is optional. Audio recording can continue alone.
      speechRef.current = null;
    }
  }, []);

  const handleStartRecording = useCallback(async () => {
    if (recordingSessionRef.current) return;
    setErrorMessage(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMessage(
        'Microphone recording is not supported in this browser environment.'
      );
      return;
    }

    const session = Symbol();
    recordingSessionRef.current = session;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The permission prompt can outlive the page that requested it.
      if (recordingSessionRef.current !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = event => {
        if (recordingSessionRef.current !== session) return;
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordingSessionRef.current !== session) return;
        const mime = recorder.mimeType || 'audio/webm';
        if (chunksRef.current.length > 0) {
          setAudioBlob(new Blob(chunksRef.current, { type: mime }));
        }
        cleanupMedia();
        setStatus('stopped');
      };

      setStartedAt(new Date());
      setElapsedMs(0);
      setAudioBlob(null);
      setInterimTranscript('');
      recorder.start(500);
      countFeature('meeting_started');
      setStatus('recording');
      startTimer();
      startSpeechRecognition();
    } catch (error) {
      if (recordingSessionRef.current !== session) return;
      cleanupMedia();
      setStatus('idle');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Microphone permission was denied.'
      );
    }
  }, [cleanupMedia, startSpeechRecognition, startTimer]);

  const combinedTranscript = useMemo(() => {
    if (!interimTranscript) return transcript;
    return transcript
      ? `${transcript}\n${interimTranscript}`
      : interimTranscript;
  }, [interimTranscript, transcript]);

  const handlePauseResume = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (status === 'recording') {
      recorder.pause();
      // Invalidate queued callbacks before aborting, even on a quick resume.
      const recognition = speechRef.current;
      speechRef.current = null;
      try {
        if (recognition?.abort) recognition.abort();
        else recognition?.stop();
      } catch {
        // Recognition may already have ended.
      }
      if (interimTranscript) {
        setTranscript(combinedTranscript);
        setInterimTranscript('');
      }
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setStatus('paused');
    } else if (status === 'paused') {
      recorder.resume();
      startTimer();
      startSpeechRecognition();
      setStatus('recording');
    }
  }, [
    combinedTranscript,
    interimTranscript,
    startSpeechRecognition,
    startTimer,
    status,
  ]);

  const handleStopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      cleanupMedia();
      setStatus('stopped');
      return;
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupMedia();
      setStatus('stopped');
    }
  }, [cleanupMedia]);

  const handleTranscribeAudio = useCallback(async () => {
    if (!audioBlob || busyAction) return;
    setBusyAction('transcribe');
    try {
      const settings = readMobileAISettings();
      const apiKey = await getMobileAIApiKey(settings.provider);
      const text = await transcribeAudioWithProvider({
        audioBlob,
        settings,
        apiKey,
      });
      setTranscript(prev => (prev.trim() ? `${prev.trim()}\n${text}` : text));
      notify.success({ title: 'Audio transcribed' });
    } catch (error) {
      notify.error({
        title: 'Transcription failed',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [audioBlob, busyAction]);

  const handleGenerateSummary = useCallback(async () => {
    const sourceText = [notes.trim(), combinedTranscript.trim()]
      .filter(Boolean)
      .join('\n\n');
    if (!sourceText || busyAction) return;

    setBusyAction('summarize');
    try {
      const settings = readMobileAISettings();
      const apiKey = await getMobileAIApiKey(settings.provider);
      const generated = await runMobileAIChat({
        settings,
        apiKey,
        systemPrompt:
          'Summarize the following voice/meeting capture into Key Takeaways and Action Items in concise Markdown.',
        messages: [{ role: 'user', content: sourceText }],
      });
      setSummary(generated);
      notify.success({ title: 'Summary ready' });
    } catch (error) {
      notify.error({
        title: 'Summary failed',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [busyAction, combinedTranscript, notes]);

  const buildMarkdown = useCallback(
    () =>
      formatMeetingNoteMarkdown({
        title,
        startedAt,
        durationMs: elapsedMs,
        notes,
        transcript: combinedTranscript,
        summary,
      }),
    [combinedTranscript, elapsedMs, notes, startedAt, summary, title]
  );

  const handleSaveAsNote = useCallback(async () => {
    if (busyAction) return;
    setBusyAction('save-note');
    try {
      const noteTitle =
        title.trim() || `Voice Note · ${startedAt.toLocaleDateString()}`;
      await saveMarkdownAsNewNote({
        workspace,
        docsService,
        workbench,
        title: noteTitle,
        markdown: buildMarkdown(),
      });
      notify.success({ title: 'Meeting note saved' });
    } catch (error) {
      notify.error({
        title: 'Could not save meeting note',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [
    buildMarkdown,
    busyAction,
    docsService,
    startedAt,
    title,
    workbench,
    workspace,
  ]);

  const handleAppendToJournal = useCallback(async () => {
    if (busyAction) return;
    setBusyAction('save-journal');
    try {
      await appendMarkdownToTodayJournal({
        workspace,
        docsService,
        journalService,
        workbench,
        markdown: buildMarkdown(),
      });
      notify.success({ title: "Added to today's journal" });
    } catch (error) {
      notify.error({
        title: 'Could not update journal',
        message: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setBusyAction(null);
    }
  }, [
    buildMarkdown,
    busyAction,
    docsService,
    journalService,
    workbench,
    workspace,
  ]);

  const header = useMemo(
    () => (
      <PageHeader back={!isTablet}>
        <span>Voice &amp; Meetings</span>
      </PageHeader>
    ),
    [isTablet]
  );

  const hasContent = Boolean(
    notes.trim() || combinedTranscript.trim() || summary.trim()
  );

  if (!enableMobileMeetings) {
    return null;
  }

  return (
    <Page header={header} tab>
      <div className={styles.root} data-testid="mobile-meetings-page">
        <div className={styles.inner}>
          <div className={styles.notice}>
            Mobile captures your device microphone for in-person meetings and
            voice notes (iOS/iPadOS and Android do not allow capturing audio
            from other apps). Saved notes stay canonical inside your Nota
            workspace.
          </div>

          <div className={styles.recorderCard}>
            <div className={styles.timerRow}>
              <span className={styles.timerText}>
                {formatMeetingDuration(elapsedMs)}
              </span>
              <span className={styles.statusBadge}>
                {status === 'recording'
                  ? 'Recording'
                  : status === 'paused'
                    ? 'Paused'
                    : status === 'stopped'
                      ? 'Ready to save'
                      : 'Idle'}
              </span>
            </div>

            {errorMessage ? (
              <div style={{ color: 'var(--nota-accent)', fontSize: 13 }}>
                {errorMessage}
              </div>
            ) : null}

            <div className={styles.controls}>
              {status === 'idle' || status === 'stopped' ? (
                <Button
                  variant="primary"
                  prefix={<MicrophoneIcon />}
                  onClick={() => {
                    handleStartRecording().catch(() => undefined);
                  }}
                  data-testid="mobile-meeting-record"
                >
                  {status === 'stopped' ? 'Record again' : 'Start recording'}
                </Button>
              ) : (
                <>
                  <Button
                    prefix={
                      status === 'recording' ? <PausePanelIcon /> : <PlayIcon />
                    }
                    onClick={handlePauseResume}
                    data-testid="mobile-meeting-pause"
                  >
                    {status === 'recording' ? 'Pause' : 'Resume'}
                  </Button>
                  <Button
                    variant="error"
                    prefix={<StopIcon />}
                    onClick={handleStopRecording}
                    data-testid="mobile-meeting-stop"
                  >
                    Stop
                  </Button>
                </>
              )}

              {audioBlob ? (
                <Button
                  loading={busyAction === 'transcribe'}
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    handleTranscribeAudio().catch(() => undefined);
                  }}
                  data-testid="mobile-meeting-transcribe"
                >
                  Transcribe audio
                </Button>
              ) : null}
            </div>
          </div>

          <label className={styles.fieldLabel}>Title</label>
          <input
            type="text"
            className={styles.input}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Weekly sync or quick voice memo"
            data-testid="mobile-meeting-title"
          />

          <label className={styles.fieldLabel}>Notes</label>
          <textarea
            className={styles.textarea}
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Jot down key points while recording..."
            data-testid="mobile-meeting-notes"
          />

          <label className={styles.fieldLabel}>Transcript</label>
          <textarea
            className={styles.textarea}
            value={combinedTranscript}
            onChange={e => {
              setInterimTranscript('');
              setTranscript(e.target.value);
            }}
            placeholder="Live captions appear here when supported, or paste/transcribe audio."
            data-testid="mobile-meeting-transcript"
          />

          {summary ? (
            <>
              <label className={styles.fieldLabel}>AI Summary</label>
              <textarea
                className={styles.textarea}
                value={summary}
                onChange={e => setSummary(e.target.value)}
                data-testid="mobile-meeting-summary"
              />
            </>
          ) : null}

          <div className={styles.saveBar}>
            <Button
              prefix={<AiIcon />}
              loading={busyAction === 'summarize'}
              disabled={!hasContent || Boolean(busyAction)}
              onClick={() => {
                handleGenerateSummary().catch(() => undefined);
              }}
              data-testid="mobile-meeting-summarize"
            >
              Summarize with AI
            </Button>
            <Button
              variant="primary"
              prefix={<NewPageIcon />}
              loading={busyAction === 'save-note'}
              disabled={!hasContent || Boolean(busyAction)}
              onClick={() => {
                handleSaveAsNote().catch(() => undefined);
              }}
              data-testid="mobile-meeting-save-note"
            >
              Save as Note
            </Button>
            <Button
              prefix={<TodayIcon />}
              loading={busyAction === 'save-journal'}
              disabled={!hasContent || Boolean(busyAction)}
              onClick={() => {
                handleAppendToJournal().catch(() => undefined);
              }}
              data-testid="mobile-meeting-save-journal"
            >
              Today&apos;s Journal
            </Button>
          </div>
        </div>
      </div>
    </Page>
  );
};
