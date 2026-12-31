import {
  AiIcon,
  CopyIcon,
  NewPageIcon,
  PlusIcon,
  SendIcon,
  SettingsIcon,
  StopIcon,
  TodayIcon,
} from '@blocksuite/icons/rc';
import { Button, IconButton, notify } from '@nota/component';
import { useBlockSuiteDocMeta } from '@nota/core/components/hooks/use-block-suite-page-meta';
import { Page } from '@nota/core/mobile/components/page';
import { PageHeader } from '@nota/core/mobile/components/page-header';
import { useTabletShell } from '@nota/core/mobile/hooks/use-tablet-layout';
import {
  appendMarkdownToTodayJournal,
  getMobileAIApiKey,
  getMobileAIProviderMeta,
  loadMobileWorkspaceContext,
  MOBILE_AI_SETTINGS_CHANGED_EVENT,
  type MobileAISettings,
  type MobileWorkspaceCitation,
  readMobileAISettings,
  runMobileAIChat,
  saveMarkdownAsNewNote,
} from '@nota/core/mobile/modules/mobile-ai';
import { preloadMobileDetailPage } from '@nota/core/mobile/utils/preload-doc';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { JournalService } from '@nota/core/modules/journal';
import { GuardService } from '@nota/core/modules/permissions';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useService, useServiceOptional } from '@nota/infra';
import { countFeature } from '@nota/track';
import { nanoid } from 'nanoid';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as styles from './styles.css';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: MobileWorkspaceCitation[];
}

interface StoredMobileChatSession {
  id: string;
  title: string;
  updatedAt: number;
  turns: ChatTurn[];
}

function sessionsStorageKey(workspaceId: string) {
  return `nota:mobile-ai-sessions:${workspaceId}`;
}

function loadSessions(workspaceId: string): StoredMobileChatSession[] {
  try {
    const raw = window.localStorage.getItem(sessionsStorageKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredMobileChatSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSessions(
  workspaceId: string,
  sessions: StoredMobileChatSession[]
) {
  try {
    window.localStorage.setItem(
      sessionsStorageKey(workspaceId),
      JSON.stringify(sessions.slice(0, 20))
    );
  } catch {
    // Ignore storage limits.
  }
}

function createEmptySession(): StoredMobileChatSession {
  return {
    id: nanoid(),
    title: 'New chat',
    updatedAt: Date.now(),
    turns: [],
  };
}

export const Component = () => {
  const { isTablet } = useTabletShell();
  const workspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const guard = useServiceOptional(GuardService);
  const journalService = useService(JournalService);
  const workbench = useService(WorkbenchService).workbench;
  const workspaceDialogService = useService(WorkspaceDialogService);
  const docMetas = useBlockSuiteDocMeta(workspace.docCollection);

  const [settings, setSettings] =
    useState<MobileAISettings>(readMobileAISettings);
  const [hasKey, setHasKey] = useState<boolean>(true);
  const [sessions, setSessions] = useState<StoredMobileChatSession[]>(() => {
    const loaded = loadSessions(workspace.id);
    return loaded.length > 0 ? loaded : [createEmptySession()];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => sessions[0]?.id ?? ''
  );
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const refreshProviderState = useCallback(() => {
    const current = readMobileAISettings();
    setSettings(current);
    if (current.provider === 'custom') {
      setHasKey(Boolean(current.baseUrl.trim()));
      return;
    }
    getMobileAIApiKey(current.provider)
      .then(key => setHasKey(Boolean(key)))
      .catch(() => setHasKey(false));
  }, []);

  useEffect(() => {
    refreshProviderState();
    const onRefresh = () => refreshProviderState();
    window.addEventListener('focus', onRefresh);
    window.addEventListener(MOBILE_AI_SETTINGS_CHANGED_EVENT, onRefresh);
    return () => {
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener(MOBILE_AI_SETTINGS_CHANGED_EVENT, onRefresh);
    };
  }, [refreshProviderState]);

  useEffect(() => {
    const loaded = loadSessions(workspace.id);
    const next = loaded.length > 0 ? loaded : [createEmptySession()];
    setSessions(next);
    setActiveSessionId(next[0].id);
    setSending(false);
    return () => {
      const controller = abortRef.current;
      abortRef.current = null;
      controller?.abort();
    };
  }, [workspace]);

  const activeSession = useMemo(
    () =>
      sessions.find(item => item.id === activeSessionId) ??
      sessions[0] ??
      createEmptySession(),
    [activeSessionId, sessions]
  );

  const providerMeta = getMobileAIProviderMeta(settings.provider);

  const updateSessionTurns = useCallback(
    (
      sessionId: string,
      updater: (session: StoredMobileChatSession) => StoredMobileChatSession
    ) => {
      setSessions(prev => {
        const updated = prev.map(item =>
          item.id === sessionId ? updater(item) : item
        );
        persistSessions(workspace.id, updated);
        return updated;
      });
    },
    [workspace.id]
  );

  const handleNewChat = useCallback(() => {
    const fresh = createEmptySession();
    setSessions(prev => {
      const next = [fresh, ...prev].slice(0, 20);
      persistSessions(workspace.id, next);
      return next;
    });
    setActiveSessionId(fresh.id);
  }, [workspace.id]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleSend = useCallback(async () => {
    const text = prompt.trim();
    if (!text || abortRef.current) return;

    const currentSettings = readMobileAISettings();
    setSettings(currentSettings);
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    // Key and storage reads may outlive Stop. Free the composer immediately.
    const finish = () => {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSending(false);
      }
    };
    controller.signal.onabort = finish;

    const userTurn: ChatTurn = { id: nanoid(), role: 'user', content: text };
    const assistantTurnId = nanoid();
    const sessionId = activeSession.id;
    const historyBefore = activeSession.turns;

    let streamedText = '';

    try {
      let apiKey: string | null;
      try {
        apiKey = await getMobileAIApiKey(currentSettings.provider);
      } catch (error) {
        if (controller.signal.aborted) return;
        notify.error({
          title: 'Could not read the AI provider key',
          message:
            error instanceof Error
              ? error.message
              : 'Check your Nota AI settings.',
        });
        return;
      }
      if (controller.signal.aborted) return;
      const context = currentSettings.useWorkspaceSearch
        ? await loadMobileWorkspaceContext(
            text,
            workspace,
            docMetas,
            guard,
            controller.signal
          )
        : null;
      if (controller.signal.aborted) return;
      controller.signal.onabort = null;
      const contextResult =
        context && readMobileAISettings().useWorkspaceSearch
          ? context
          : { contextText: '', citations: [] };

      setPrompt(value => (value === prompt ? '' : value));
      updateSessionTurns(sessionId, session => ({
        ...session,
        title: session.turns.length === 0 ? text.slice(0, 36) : session.title,
        updatedAt: Date.now(),
        turns: [
          ...session.turns,
          userTurn,
          {
            id: assistantTurnId,
            role: 'assistant',
            content: '',
            citations: contextResult.citations,
          },
        ],
      }));

      const reply = await runMobileAIChat({
        settings: currentSettings,
        apiKey,
        workspaceContext: contextResult.contextText,
        messages: [...historyBefore, userTurn].map(turn => ({
          role: turn.role,
          content: turn.content,
        })),
        signal: controller.signal,
        onDelta: delta => {
          if (controller.signal.aborted) return;
          streamedText += delta;
          const nextContent = streamedText;
          setSessions(prev =>
            prev.map(item =>
              item.id !== sessionId
                ? item
                : {
                    ...item,
                    turns: item.turns.map(turn =>
                      turn.id === assistantTurnId
                        ? { ...turn, content: nextContent }
                        : turn
                    ),
                  }
            )
          );
        },
      });

      controller.signal.throwIfAborted();
      updateSessionTurns(sessionId, session => ({
        ...session,
        updatedAt: Date.now(),
        turns: session.turns.map(turn =>
          turn.id === assistantTurnId ? { ...turn, content: reply } : turn
        ),
      }));
      if (reply.trim()) {
        countFeature('ai_reply_completed');
      }
    } catch (error) {
      if (abortRef.current !== controller) return;
      if (controller.signal.aborted) {
        updateSessionTurns(sessionId, session => ({
          ...session,
          updatedAt: Date.now(),
          turns: streamedText.trim()
            ? session.turns.map(turn =>
                turn.id === assistantTurnId
                  ? { ...turn, content: streamedText.trim() }
                  : turn
              )
            : session.turns.filter(turn => turn.id !== assistantTurnId),
        }));
      } else {
        const message =
          error instanceof Error
            ? error.message
            : 'Could not reach AI provider.';
        notify.error({
          title: 'Nota AI request failed',
          message,
        });
        updateSessionTurns(sessionId, session => ({
          ...session,
          updatedAt: Date.now(),
          turns: session.turns.map(turn =>
            turn.id === assistantTurnId
              ? { ...turn, content: `Error: ${message}` }
              : turn
          ),
        }));
      }
    } finally {
      finish();
    }
  }, [
    activeSession.id,
    activeSession.turns,
    docMetas,
    guard,
    prompt,
    updateSessionTurns,
    workspace,
  ]);

  const handleSaveAsNote = useCallback(
    async (content: string) => {
      try {
        await saveMarkdownAsNewNote({
          workspace,
          docsService,
          workbench,
          title: `AI Note · ${new Date().toLocaleDateString()}`,
          markdown: content,
        });
        notify.success({ title: 'Saved as a new note' });
      } catch (error) {
        notify.error({
          title: 'Failed to save note',
          message:
            error instanceof Error ? error.message : 'Please try again later.',
        });
      }
    },
    [docsService, workbench, workspace]
  );

  const handleAppendToJournal = useCallback(
    async (content: string) => {
      try {
        await appendMarkdownToTodayJournal({
          workspace,
          docsService,
          journalService,
          workbench,
          markdown: content,
        });
        notify.success({ title: "Appended to today's journal" });
      } catch (error) {
        notify.error({
          title: 'Failed to update journal',
          message:
            error instanceof Error ? error.message : 'Please try again later.',
        });
      }
    },
    [docsService, journalService, workbench, workspace]
  );

  const handleCopy = useCallback(async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      notify.success({ title: 'Copied to clipboard' });
    } catch {
      notify.error({ title: 'Clipboard unavailable' });
    }
  }, []);

  const openAISettings = useCallback(() => {
    workspaceDialogService.open('setting', { activeTab: 'ai' });
  }, [workspaceDialogService]);

  const header = useMemo(
    () => (
      <PageHeader
        back={!isTablet}
        suffix={
          <div className={styles.topBarActions}>
            <IconButton
              size={24}
              icon={<PlusIcon />}
              aria-label="New chat"
              data-testid="mobile-ai-new-chat"
              onClick={handleNewChat}
            />
            <IconButton
              size={24}
              icon={<SettingsIcon />}
              aria-label="AI settings"
              data-testid="mobile-ai-settings-button"
              onClick={openAISettings}
            />
          </div>
        }
      >
        <span>Nota AI</span>
      </PageHeader>
    ),
    [handleNewChat, isTablet, openAISettings]
  );

  return (
    <Page header={header} tab>
      <div className={styles.root} data-testid="mobile-ai-page">
        <div className={styles.inner}>
          {!hasKey ? (
            <div
              className={styles.setupBanner}
              data-testid="mobile-ai-setup-banner"
            >
              <div className={styles.setupText}>
                <strong>Configure {providerMeta.label}</strong>
                <span>
                  Add your own API key or custom endpoint URL in Settings to
                  chat with Nota AI.
                </span>
              </div>
              <Button variant="primary" onClick={openAISettings}>
                Configure
              </Button>
            </div>
          ) : null}

          {sessions.length > 1 ? (
            <div className={styles.sessionBar}>
              {sessions.slice(0, 6).map(session => (
                <button
                  key={session.id}
                  type="button"
                  className={styles.sessionPill}
                  data-active={session.id === activeSession.id}
                  onClick={() => setActiveSessionId(session.id)}
                >
                  {session.title}
                </button>
              ))}
            </div>
          ) : null}

          <div className={styles.messages}>
            {activeSession.turns.length === 0 ? (
              <div className={styles.emptyState}>
                <AiIcon fontSize={32} />
                <div className={styles.emptyTitle}>
                  Ask Nota AI ({providerMeta.label})
                </div>
                <span>
                  Uses your own credentials and optionally grounds answers in
                  your local workspace notes.
                </span>
              </div>
            ) : (
              activeSession.turns.map(turn => (
                <div
                  key={turn.id}
                  className={styles.messageCard}
                  data-role={turn.role}
                >
                  <div className={styles.messageBody}>
                    {turn.content || (sending ? 'Thinking...' : '')}
                  </div>
                  {turn.citations && turn.citations.length > 0 ? (
                    <div className={styles.citationRow}>
                      {turn.citations.map(citation => (
                        <button
                          key={citation.docId}
                          type="button"
                          className={styles.citationChip}
                          onTouchStart={() => {
                            preloadMobileDetailPage();
                            docsService.preloadDoc(citation.docId);
                          }}
                          onClick={() => workbench.openDoc(citation.docId)}
                        >
                          {citation.title}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {turn.role === 'assistant' && turn.content ? (
                    <div className={styles.actionRow}>
                      <Button
                        size="default"
                        prefix={<CopyIcon />}
                        onClick={() => {
                          handleCopy(turn.content).catch(() => undefined);
                        }}
                      >
                        Copy
                      </Button>
                      <Button
                        size="default"
                        prefix={<NewPageIcon />}
                        onClick={() => {
                          handleSaveAsNote(turn.content).catch(() => undefined);
                        }}
                      >
                        Save as Note
                      </Button>
                      <Button
                        size="default"
                        prefix={<TodayIcon />}
                        onClick={() => {
                          handleAppendToJournal(turn.content).catch(
                            () => undefined
                          );
                        }}
                      >
                        Today&apos;s Journal
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className={styles.composer}>
            <textarea
              className={styles.textarea}
              rows={1}
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              placeholder={`Message ${providerMeta.label} (${settings.model})...`}
              data-testid="mobile-ai-input"
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  // WebKit can clear isComposing before the IME confirmation keydown.
                  const { isComposing, keyCode } = e.nativeEvent;
                  if (isComposing || keyCode === 229) return;
                  e.preventDefault();
                  handleSend().catch(() => undefined);
                }
              }}
            />
            {sending ? (
              <IconButton
                size={28}
                icon={<StopIcon />}
                aria-label="Stop generating"
                data-testid="mobile-ai-stop"
                onClick={handleStop}
              />
            ) : (
              <IconButton
                size={28}
                icon={<SendIcon />}
                disabled={!prompt.trim()}
                aria-label="Send message"
                data-testid="mobile-ai-send"
                onClick={() => {
                  handleSend().catch(() => undefined);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </Page>
  );
};
