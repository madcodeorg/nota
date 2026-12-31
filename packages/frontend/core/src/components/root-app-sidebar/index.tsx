import {
  IconButton,
  Menu,
  MenuItem as MenuOption,
  MenuSeparator,
  toast,
  useConfirmModal,
} from '@nota/component';
import { AIProvider } from '@nota/core/blocksuite/ai/provider';
import {
  HomeThumbnail,
  useRecentNotes,
} from '@nota/core/components/home-recent';
import { NotaWordmark } from '@nota/core/components/nota-wordmark';
import { AppSidebarService } from '@nota/core/modules/app-sidebar/services/app-sidebar';
import {
  AddPageButton,
  AppSidebar,
  MenuItem,
  SidebarSwitch,
} from '@nota/core/modules/app-sidebar/views';
import { ServerService } from '@nota/core/modules/cloud';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { CMDKQuickSearchService } from '@nota/core/modules/quicksearch/services/cmdk';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService, useServices } from '@nota/infra';
import dayjs from 'dayjs';
import type { ReactElement } from 'react';
import {
  Fragment,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { IconType } from 'react-icons';
import {
  LuArrowLeft,
  LuAudioLines,
  LuCalendarDays,
  LuFiles,
  LuGlobe,
  LuHouse,
  LuLayers,
  LuNetwork,
  LuPlus,
  LuSearch,
  LuSettings,
  LuSparkles,
  LuSquareCheck,
  LuStar,
  LuTags,
  LuTrash2,
} from 'react-icons/lu';
import {
  RiAddLine,
  RiDeleteBin6Line,
  RiFileTextLine,
  RiMoreFill,
  RiPushpinFill,
  RiPushpinLine,
  RiUnpinLine,
} from 'react-icons/ri';

import { NavigationPanelOrganize } from '../../desktop/components/navigation-panel';
import { CollapsibleSection } from '../../desktop/components/navigation-panel/layouts/collapsible-section';
import { useNavigationPanelDocNodeOperations } from '../../desktop/components/navigation-panel/nodes/doc/operations';
import { useFavoriteDropTarget } from '../../desktop/components/navigation-panel/sections/favorites/dnd';
import { getContextDocIdFromPathname } from '../../desktop/pages/workspace/detail-page/tabs/chat-panel-session';
import {
  formatElapsedTime,
  meetingDurationSeconds,
} from '../../desktop/pages/workspace/meetings/meeting-save';
import { WorkbenchService } from '../../modules/workbench';
import { useSaveWebPage } from '../web-clip/use-save-web-page';
import { WorkspaceNavigator } from '../workspace-selector';
import {
  activeDocEditor$,
  aiPanelSlot$,
  chatHistoryVersion$,
  fullChatSessionId$,
  linkSidebarChat,
  notifyChatHistoryChanged,
  pagePanelSlot$,
  pendingFullChatSessionId$,
  pendingNewFullChat$,
  setSidebarSection,
  sidebarChat$,
  sidebarSection$,
} from './ai-panel-slot';
import * as styles from './index.css';
import UserInfo from './user-info';

const EditorChatPanel = lazy(() =>
  import('../../desktop/pages/workspace/detail-page/tabs/chat').then(m => ({
    default: m.EditorChatPanel,
  }))
);

const INITIAL_MEETING_HISTORY_LIMIT = 12;

type MeetingHistoryItem = {
  createdAt: string;
  docId?: string | null;
  id: string;
  recordingDurationMs?: number | null;
  status: 'recording' | 'stopped';
  transcriptSegments?: { endMs: number }[];
};

type MeetingListResponse = {
  meetings: MeetingHistoryItem[];
};

async function meetingJsonRequest<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      (data && typeof data === 'object' && 'error' in data
        ? String(data.error)
        : '') || `Request failed: ${response.status}`
    );
  }
  return data as T;
}

function formatHistoryTime(value: string) {
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('MMM D, h:mm A') : 'Meeting';
}

function meetingTitle(meeting: MeetingHistoryItem) {
  return `Meeting ${formatHistoryTime(meeting.createdAt)}`;
}

const SearchNavItem = ({ compact }: { compact: boolean }) => {
  const { cMDKQuickSearchService } = useServices({ CMDKQuickSearchService });
  const shortcut = environment.isMacOs ? '⌘K' : 'Ctrl K';

  return (
    <button
      type="button"
      className={styles.searchBar}
      aria-label="Search"
      title={compact ? 'Search (' + shortcut + ')' : undefined}
      data-testid="slider-bar-quick-search-button"
      data-event-props="$.navigationPanel.$.quickSearch"
      onClick={() => cMDKQuickSearchService.toggle()}
    >
      <LuSearch aria-hidden size={17} className={styles.searchBarIcon} />
      {!compact && (
        <>
          <span className={styles.searchBarLabel}>Search</span>
          <kbd className={styles.searchBarShortcut}>{shortcut}</kbd>
        </>
      )}
    </button>
  );
};

const SaveWebPageItem = () => {
  const saveWebPage = useSaveWebPage();
  return (
    <MenuOption
      data-testid="sidebar-save-web-page-button"
      prefixIcon={<LuGlobe size={18} />}
      onClick={saveWebPage}
    >
      Save web page
    </MenuOption>
  );
};

const WorkspaceSwitcher = ({ compact }: { compact: boolean }) => {
  const workbench = useService(WorkbenchService).workbench;
  const dialogs = useService(WorkspaceDialogService);
  const open = useLiveData(workbench.workspaceSelectorOpen$);
  const setOpen = useCallback(
    (open: boolean) => workbench.setWorkspaceSelectorOpen(open),
    [workbench]
  );
  return (
    <WorkspaceNavigator
      dense
      className={styles.workspace}
      showEnableCloudButton
      showSyncStatus={!compact}
      showArrowDownIcon={!compact}
      avatarOnly={compact}
      open={open}
      onOpenChange={setOpen}
      menuActions={
        <>
          {BUILD_CONFIG.isElectron && <SaveWebPageItem />}
          <MenuOption
            prefixIcon={<LuSettings size={18} />}
            onClick={() =>
              dialogs.open('setting', { activeTab: 'workspace:preference' })
            }
          >
            Workspace settings
          </MenuOption>
        </>
      }
    />
  );
};

type Destination = {
  id: string;
  label: string;
  icon: IconType;
  url: string;
  testId?: string;
  labelTestId?: string;
};

const primary: Destination[] = [
  { id: 'home', label: 'Home', icon: LuHouse, url: '/home' },
  {
    id: 'notes',
    label: 'All notes',
    icon: LuFiles,
    url: '/all',
    labelTestId: 'all-pages',
  },
  { id: 'journals', label: 'Journals', icon: LuCalendarDays, url: '/journals' },
  { id: 'tasks', label: 'Tasks', icon: LuSquareCheck, url: '/tasks' },
  {
    id: 'meetings',
    label: 'Meetings',
    icon: LuAudioLines,
    url: '/meetings',
    testId: 'sidebar-meetings-button',
    labelTestId: 'meetings',
  },
  {
    id: 'ai',
    label: 'Nota AI',
    icon: LuSparkles,
    url: '/chat',
    testId: 'sidebar-chats-button',
  },
];

const favoritesLink: Destination = {
  id: 'favorites',
  label: 'Favorites',
  icon: LuStar,
  url: '/home?tab=favorites',
};

const library: Destination[] = [
  { id: 'tags', label: 'Tags', icon: LuTags, url: '/tag' },
  {
    id: 'collections',
    label: 'Collections',
    icon: LuLayers,
    url: '/collection',
  },
  { id: 'graph', label: 'Graph', icon: LuNetwork, url: '/graph' },
];

const trash: Destination = {
  id: 'trash',
  label: 'Trash',
  icon: LuTrash2,
  url: '/trash',
  testId: 'sidebar-tray-trash',
};

const NavItem = ({
  destination: { id, label, icon: Icon, url, testId, labelTestId },
  compact = false,
}: {
  destination: Destination;
  compact?: boolean;
}) => {
  const workbench = useService(WorkbenchService).workbench;
  const { pathname, search } = useLiveData(workbench.location$);
  const favorites =
    pathname === '/home' &&
    new URLSearchParams(search).get('tab') === 'favorites';
  const active = favorites
    ? id === 'favorites'
    : pathname === url || pathname.startsWith(url + '/');
  const createLabel =
    id === 'meetings' ? 'New meeting' : id === 'ai' ? 'New chat' : null;
  const open = (create = false) => {
    setSidebarSection(
      id === 'meetings' ? 'meetings' : id === 'ai' ? 'chats' : 'notes'
    );
    if (create && id === 'ai') pendingNewFullChat$.next(true);
    workbench.open(
      create && id === 'meetings'
        ? { pathname: '/meetings', search: '?new=1' }
        : url,
      { at: 'active' }
    );
  };
  return (
    <div className={styles.navRow} data-active={active}>
      <button
        type="button"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        title={compact ? label : undefined}
        className={styles.navLink}
        data-testid={(!compact && testId) || 'sidebar-rail-' + id}
        onClick={() => open()}
      >
        <Icon size={compact ? 20 : 18} aria-hidden />
        {!compact && (
          <span className={styles.rowTitle} data-testid={labelTestId}>
            {label}
          </span>
        )}
      </button>
      {!compact && createLabel && (
        <button
          type="button"
          title={createLabel}
          aria-label={createLabel}
          className={styles.rowAction}
          onClick={() => open(true)}
        >
          <LuPlus size={16} aria-hidden />
        </button>
      )}
    </div>
  );
};

const FavoritesLink = () => {
  const workbench = useService(WorkbenchService).workbench;
  const showFavorites = useCallback(() => {
    setSidebarSection('notes');
    workbench.open(favoritesLink.url, { at: 'active' });
  }, [workbench]);
  const { dropTargetRef, draggedOverDraggable } =
    useFavoriteDropTarget(showFavorites);
  return (
    <div
      ref={dropTargetRef}
      className={styles.favoriteTarget}
      data-dragged-over={!!draggedOverDraggable}
    >
      <NavItem destination={favoritesLink} />
    </div>
  );
};

const MeetingHistorySidebar = () => {
  const { workbenchService } = useServices({ WorkbenchService });
  const workspace = useService(WorkspaceService).workspace;
  const workbench = workbenchService.workbench;
  const location = useLiveData(workbench.location$);
  const [meetings, setMeetings] = useState<MeetingHistoryItem[]>([]);
  const selectedMeetingId = useMemo(
    () =>
      location.pathname === '/meetings'
        ? new URLSearchParams(location.search).get('meetingId')
        : meetings.find(
            meeting =>
              meeting.docId && location.pathname === `/${meeting.docId}`
          )?.id,
    [location.pathname, location.search, meetings]
  );
  const [visibleCount, setVisibleCount] = useState(
    INITIAL_MEETING_HISTORY_LIMIT
  );
  const [busy, setBusy] = useState(false);

  const refreshMeetings = useCallback(async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ workspaceId: workspace.id });
      const data = await meetingJsonRequest<MeetingListResponse>(
        `/v1/meetings?${params.toString()}`
      );
      setMeetings(data.meetings);
    } catch (error) {
      console.warn('Failed to load meeting history', error);
    } finally {
      setBusy(false);
    }
  }, [workspace.id]);

  useEffect(() => {
    refreshMeetings().catch(console.error);
  }, [refreshMeetings]);

  useEffect(() => {
    const onRefresh = () => {
      refreshMeetings().catch(console.error);
    };
    window.addEventListener('nota:meetings-history-refresh', onRefresh);
    return () => {
      window.removeEventListener('nota:meetings-history-refresh', onRefresh);
    };
  }, [refreshMeetings]);

  const visibleMeetings = useMemo(
    () => meetings.slice(0, visibleCount),
    [meetings, visibleCount]
  );

  return (
    <div className={styles.historyRoot}>
      <div className={styles.historyHeader}>
        <div className={styles.historyTitle}>Meetings</div>
        <div className={styles.historyCount}>
          {busy ? 'Loading...' : `${meetings.length} saved`}
        </div>
      </div>
      <div className={styles.historyList}>
        {visibleMeetings.length ? (
          visibleMeetings.map(meeting => (
            <button
              className={styles.historyItem}
              data-selected={meeting.id === selectedMeetingId}
              key={meeting.id}
              type="button"
              onClick={() => {
                workbench.open(
                  {
                    pathname: '/meetings',
                    search: `?meetingId=${encodeURIComponent(meeting.id)}`,
                  },
                  { at: 'active' }
                );
              }}
            >
              <span className={styles.historyItemTitle}>
                {meetingTitle(meeting)}
              </span>
              <span className={styles.historyItemMeta}>
                {meeting.status === 'stopped'
                  ? `${formatElapsedTime(meetingDurationSeconds(meeting))} · `
                  : 'Recording · '}
                {(meeting.transcriptSegments?.length ?? 0).toLocaleString()}{' '}
                transcript lines
              </span>
              {meeting.docId ? (
                <span
                  className={styles.historyItemLink}
                  role="button"
                  tabIndex={0}
                  onClick={event => {
                    event.stopPropagation();
                    workbench.openDoc(meeting.docId as string, {
                      at: 'active',
                    });
                  }}
                  onKeyDown={event => {
                    if (event.key !== 'Enter' && event.key !== ' ') {
                      return;
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    workbench.openDoc(meeting.docId as string, {
                      at: 'active',
                    });
                  }}
                >
                  Open notes
                </span>
              ) : null}
            </button>
          ))
        ) : (
          <div className={styles.historyEmpty}>No recorded meetings yet.</div>
        )}
        {meetings.length > visibleCount ? (
          <button
            className={styles.historyMoreButton}
            type="button"
            onClick={() => {
              setVisibleCount(count => count + INITIAL_MEETING_HISTORY_LIMIT);
            }}
          >
            More
          </button>
        ) : null}
      </div>
    </div>
  );
};

const CHAT_HISTORY_PAGE_SIZE = 20;

type ChatHistoryItem = BlockSuitePresets.AIRecentSession;

const ChatHistoryRow = ({
  session,
  selected,
  onOpen,
}: {
  session: ChatHistoryItem;
  selected: boolean;
  onOpen: (sessionId: string) => void;
}) => {
  const docDisplayMetaService = useService(DocDisplayMetaService);
  const workbench = useService(WorkbenchService).workbench;
  const t = useI18n();
  const { openConfirmModal } = useConfirmModal();
  const [menuOpen, setMenuOpen] = useState(false);
  const docTitle = useLiveData(
    session.docId ? docDisplayMetaService.title$(session.docId) : null
  );

  const togglePin = useCallback(() => {
    Promise.resolve(
      AIProvider.session?.updateSession({
        sessionId: session.sessionId,
        pinned: !session.pinned,
      })
    )
      .then(notifyChatHistoryChanged)
      .catch(error => {
        console.error(error);
        toast('Could not update the chat');
      });
  }, [session.pinned, session.sessionId]);

  const deleteChat = useCallback(() => {
    openConfirmModal({
      title: t['com.affine.ai.chat-panel.session.delete.confirm.title'](),
      description:
        t['com.affine.ai.chat-panel.session.delete.confirm.message'](),
      confirmText: t['Delete'](),
      cancelText: t['Cancel'](),
      confirmButtonOptions: { variant: 'error' },
      onConfirm: async () => {
        try {
          await AIProvider.histories?.cleanup(
            session.workspaceId,
            session.docId || undefined,
            [session.sessionId]
          );
        } catch (error) {
          console.error(error);
          toast(t['com.affine.ai.chat-panel.session.delete.toast.failed']());
          return;
        }
        if (fullChatSessionId$.value === session.sessionId) {
          pendingNewFullChat$.next(true);
        }
        notifyChatHistoryChanged();
        toast(t['com.affine.ai.chat-panel.session.delete.toast.success']());
      },
    });
  }, [openConfirmModal, session, t]);

  const linkedDocId = session.docId;
  const menuItems = (
    <>
      {linkedDocId && docTitle ? (
        <MenuOption
          prefixIcon={<RiFileTextLine size={18} />}
          onClick={() => workbench.openDoc(linkedDocId, { at: 'active' })}
        >
          Open linked note
        </MenuOption>
      ) : null}
      <MenuOption
        prefixIcon={
          session.pinned ? (
            <RiUnpinLine size={18} />
          ) : (
            <RiPushpinLine size={18} />
          )
        }
        onClick={togglePin}
      >
        {session.pinned ? 'Unpin' : 'Pin'}
      </MenuOption>
      <MenuSeparator />
      <MenuOption
        type="danger"
        prefixIcon={<RiDeleteBin6Line size={18} />}
        onClick={deleteChat}
      >
        {t['Delete']()}
      </MenuOption>
    </>
  );

  return (
    <div className={styles.historyItemRow} data-menu-open={menuOpen}>
      <button
        className={styles.historyItem}
        data-selected={selected}
        data-testid="sidebar-chat-history-item"
        type="button"
        onClick={() => onOpen(session.sessionId)}
      >
        <span className={styles.historyItemTitle}>
          {session.pinned ? (
            <RiPushpinFill
              aria-label="Pinned"
              className={styles.historyItemPin}
              size={12}
            />
          ) : null}
          {session.title || 'New chat'}
        </span>
        <span className={styles.historyItemMeta}>
          {formatHistoryTime(session.updatedAt)}
          {docTitle ? ` · ${docTitle}` : ''}
        </span>
      </button>
      <div className={styles.historyItemMenu}>
        <Menu
          items={menuItems}
          rootOptions={{ open: menuOpen, onOpenChange: setMenuOpen }}
        >
          <IconButton
            size="16"
            aria-label="More actions"
            data-testid="sidebar-chat-history-more"
          >
            <RiMoreFill size={16} />
          </IconButton>
        </Menu>
      </div>
    </div>
  );
};

const ChatHistorySidebar = () => {
  const workbench = useService(WorkbenchService).workbench;
  const workspaceId = useService(WorkspaceService).workspace.id;
  const onChatPage = useLiveData(
    workbench.location$.selector(location => location.pathname === '/chat')
  );
  const currentSessionId = useLiveData(fullChatSessionId$);
  const version = useLiveData(chatHistoryVersion$);
  const [sessions, setSessions] = useState<ChatHistoryItem[] | null>(null);
  const [limit, setLimit] = useState(CHAT_HISTORY_PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    let disposed = false;
    // Reload the whole visible range so renamed or deleted chats update too.
    Promise.resolve(
      AIProvider.session?.getRecentSessions(workspaceId, limit + 1, 0)
    )
      .then(result => {
        if (disposed) return;
        const list = result ?? [];
        setSessions(list.slice(0, limit));
        setHasMore(list.length > limit);
      })
      .catch(error => {
        console.warn('Failed to load chat history', error);
        if (!disposed) setSessions(prev => prev ?? []);
      });
    return () => {
      disposed = true;
    };
  }, [limit, version, workspaceId]);

  const openSession = useCallback(
    (sessionId: string) => {
      pendingFullChatSessionId$.next(sessionId);
      workbench.open('/chat', { at: 'active' });
    },
    [workbench]
  );

  return (
    <div className={styles.historyRoot}>
      <div className={styles.historyHeader}>
        <div className={styles.historyTitle}>Chats</div>
        <div className={styles.historyCount}>
          {sessions
            ? `${sessions.length}${hasMore ? '+' : ''} saved`
            : 'Loading...'}
        </div>
      </div>
      <div className={styles.historyList}>
        {sessions?.length ? (
          sessions.map(session => (
            <ChatHistoryRow
              key={session.sessionId}
              session={session}
              selected={onChatPage && session.sessionId === currentSessionId}
              onOpen={openSession}
            />
          ))
        ) : sessions ? (
          <div className={styles.historyEmpty}>No chats yet.</div>
        ) : null}
        {hasMore ? (
          <button
            className={styles.historyMoreButton}
            type="button"
            onClick={() => setLimit(count => count + CHAT_HISTORY_PAGE_SIZE)}
          >
            More
          </button>
        ) : null}
      </div>
    </div>
  );
};

/**
 * This is for the whole affine app sidebar.
 * This component wraps the app sidebar in `@nota/component` with logic and data.
 *
 */
const RecentNoteRow = memo(function RecentNoteRow({
  docId,
}: {
  docId: string;
}) {
  const {
    docsService,
    workbenchService,
    docDisplayMetaService,
    workspaceDialogService,
  } = useServices({
    DocsService,
    WorkbenchService,
    DocDisplayMetaService,
    WorkspaceDialogService,
  });
  const workbench = workbenchService.workbench;
  const title = useLiveData(
    useMemo(
      () => docDisplayMetaService.title$(docId),
      [docDisplayMetaService, docId]
    )
  );
  const active = useLiveData(
    useMemo(
      () =>
        workbench.location$.selector(
          location => location.pathname === `/${docId}`
        ),
      [workbench, docId]
    )
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const operations = useNavigationPanelDocNodeOperations(
    docId,
    useMemo(
      () => ({
        openInfoModal: () => workspaceDialogService.open('doc-info', { docId }),
        openNodeCollapsed: () => {},
      }),
      [docId, workspaceDialogService]
    )
  );
  const menuItems = useMemo(
    () =>
      operations
        .filter(operation => !operation.inline)
        .sort((a, b) => a.index - b.index)
        .map((operation, i) => <Fragment key={i}>{operation.view}</Fragment>),
    [operations]
  );
  const handlePreload = useCallback(() => {
    docsService.preloadDoc(docId);
  }, [docsService, docId]);
  const handleOpen = useCallback(() => {
    workbench.openDoc(docId, { at: 'active' });
  }, [docId, workbench]);
  return (
    <div
      className={styles.navRow}
      data-active={active}
      data-menu-open={menuOpen}
      onPointerEnter={handlePreload}
      onFocus={handlePreload}
    >
      <button
        type="button"
        className={styles.navLink}
        aria-current={active ? 'page' : undefined}
        onClick={handleOpen}
      >
        <HomeThumbnail docId={docId} className={styles.thumbnail} />
        <span className={styles.rowTitle}>{title}</span>
      </button>
      <span className={styles.rowAction}>
        <Menu
          items={menuItems}
          rootOptions={{ open: menuOpen, onOpenChange: setMenuOpen }}
        >
          <IconButton
            size="16"
            aria-label="More actions"
            data-testid="sidebar-recent-note-more"
          >
            <RiMoreFill size={16} />
          </IconButton>
        </Menu>
      </span>
    </div>
  );
});

const RecentNotes = () => {
  const recent = useRecentNotes(4);
  if (!recent.length) return null;
  return (
    <CollapsibleSection
      path={['recents']}
      title="Recent"
      testId="sidebar-recents"
    >
      {recent.map(({ id }) => (
        <RecentNoteRow key={id} docId={id} />
      ))}
    </CollapsibleSection>
  );
};

// The sidebar owns the chat so it keeps running while the user moves between
// pages. It stays linked to the note it was opened from.
const AIPanel = ({ visible }: { visible: boolean }) => {
  const workbench = useService(WorkbenchService).workbench;
  const location = useLiveData(workbench.location$);
  const contextDocId = getContextDocIdFromPathname(location.pathname);
  const docsService = useService(DocsService);
  const workspaceId = useService(WorkspaceService).workspace.id;
  const target = useLiveData(sidebarChat$);
  const editor = useLiveData(activeDocEditor$);
  const docListReady = useLiveData(docsService.list.isReady$);
  const linkedDoc = useLiveData(
    useMemo(
      () => (target ? docsService.list.doc$(target.docId) : null),
      [docsService, target]
    )
  );
  const linkedDocTrashed = useLiveData(linkedDoc?.trash$);
  const linkedDocMissing =
    !!target && docListReady && (!linkedDoc || !!linkedDocTrashed);
  const slotRef = useCallback((node: HTMLDivElement | null) => {
    aiPanelSlot$.next(node);
  }, []);

  // The link is a note id in this workspace; it means nothing in another one.
  useEffect(() => {
    return () => sidebarChat$.next(null);
  }, [workspaceId]);

  useEffect(() => {
    if (linkedDocMissing) {
      sidebarChat$.next(null);
    }
  }, [linkedDocMissing]);

  useEffect(() => {
    if (visible && !target && contextDocId) {
      linkSidebarChat({ docId: contextDocId });
    }
  }, [contextDocId, target, visible]);

  return (
    <div className={styles.aiPanel} ref={slotRef}>
      {target && !linkedDocMissing ? (
        <Suspense fallback={null}>
          <EditorChatPanel target={target} editor={editor} />
        </Suspense>
      ) : (
        <div className={styles.aiPanelFallback}>
          <MenuItem
            icon={<RiAddLine size={18} />}
            onClick={() => workbench.open('/chat', { at: 'active' })}
          >
            <span>New chat</span>
          </MenuItem>
        </div>
      )}
    </div>
  );
};

const SidebarNavigation = ({
  compact,
  aiEnabled,
  section,
}: {
  compact: boolean;
  aiEnabled: boolean;
  section: 'notes' | 'meetings' | 'chats';
}) => {
  const dialogs = useService(WorkspaceDialogService);
  return (
    <div className={styles.navigation} data-compact={compact}>
      {!BUILD_CONFIG.isElectron && (
        <div className={styles.brand}>
          {!compact && <NotaWordmark width={64} />}
          <SidebarSwitch show />
        </div>
      )}
      <WorkspaceSwitcher compact={compact} />
      <div className={styles.actions}>
        <SearchNavItem compact={compact} />
        <AddPageButton className={styles.compose} />
      </div>
      <div className={styles.scrollArea}>
        <div className={styles.primary} data-testid="sidebar-nav-bar">
          {primary.map(item =>
            item.id === 'ai' && !aiEnabled ? null : (
              <NavItem destination={item} key={item.id} compact={compact} />
            )
          )}
        </div>
        {!compact && (
          <div className={styles.sections}>
            {section === 'meetings' && <MeetingHistorySidebar />}
            {section === 'chats' && <ChatHistorySidebar />}
            {section === 'notes' && (
              <>
                <NavigationPanelOrganize />
                <RecentNotes />
                <CollapsibleSection
                  path={['library']}
                  title="Library"
                  testId="sidebar-library"
                >
                  <FavoritesLink />
                  {library.map(item => (
                    <NavItem destination={item} key={item.id} />
                  ))}
                </CollapsibleSection>
              </>
            )}
          </div>
        )}
      </div>
      <NavItem destination={trash} compact={compact} />
      <div className={styles.footer}>
        <UserInfo size={28} showName={!compact} />
        <button
          type="button"
          className={styles.settings}
          title="Settings"
          aria-label="Settings"
          onClick={() => dialogs.open('setting', { activeTab: 'appearance' })}
        >
          <LuSettings aria-hidden size={18} />
        </button>
      </div>
    </div>
  );
};

// The current view's page panels (properties, outline, frames, comments,
// journal, export...) that used to live in the right sidebar.
const PagePanel = ({ visible }: { visible: boolean }) => {
  const workbench = useService(WorkbenchService).workbench;
  // Page tabs only render their body while the workbench sidebar is "open".
  // That sidebar no longer has its own column, so the flag follows this panel.
  useEffect(() => {
    workbench.setSidebarOpen(visible);
  }, [visible, workbench]);
  const slotRef = useCallback((node: HTMLDivElement | null) => {
    pagePanelSlot$.next(node);
  }, []);
  return <div className={styles.pagePanel} ref={slotRef} />;
};

export const RootAppSidebar = memo((): ReactElement => {
  const { workbenchService } = useServices({ WorkbenchService });
  const featureFlagService = useService(FeatureFlagService);
  const serverService = useService(ServerService);
  const serverFeatures = useLiveData(serverService.server.features$);
  const enableAI = useLiveData(featureFlagService.flags.enable_ai.$);
  const aiEnabled = !!enableAI && !!serverFeatures?.copilot;

  const workbench = workbenchService.workbench;
  const appSidebar = useService(AppSidebarService).sidebar;
  const sidebarOpen = useLiveData(appSidebar.open$);
  const hovering = useLiveData(appSidebar.hovering$);
  const expanded = sidebarOpen || hovering;
  const storedSection = useLiveData(sidebarSection$);
  const { pathname } = useLiveData(workbench.location$);
  const isDoc = !!getContextDocIdFromPathname(pathname);
  const linkedChat = useLiveData(sidebarChat$);
  const showAI = aiEnabled && storedSection === 'ai' && (isDoc || !!linkedChat);
  const showPage = storedSection === 'page' && pathname !== '/home';
  const history =
    pathname === '/meetings' || (isDoc && storedSection === 'meetings');
  const chats =
    aiEnabled && (pathname === '/chat' || (isDoc && storedSection === 'chats'));

  return (
    <AppSidebar
      rail={
        !expanded && (
          <SidebarNavigation compact aiEnabled={aiEnabled} section="notes" />
        )
      }
    >
      <div className={styles.shell}>
        {expanded &&
          (showAI || showPage ? (
            <button
              type="button"
              className={styles.back}
              onClick={() => setSidebarSection('notes')}
            >
              <LuArrowLeft size={16} aria-hidden />
              Back to navigation
            </button>
          ) : (
            <SidebarNavigation
              compact={false}
              aiEnabled={aiEnabled}
              section={history ? 'meetings' : chats ? 'chats' : 'notes'}
            />
          ))}
        {aiEnabled && (
          <div className={styles.aiPanelHost} data-hidden={!showAI}>
            <AIPanel visible={showAI} />
          </div>
        )}
        <div className={styles.aiPanelHost} data-hidden={!showPage}>
          <PagePanel visible={showPage} />
        </div>
      </div>
    </AppSidebar>
  );
});

RootAppSidebar.displayName = 'memo(RootAppSidebar)';
