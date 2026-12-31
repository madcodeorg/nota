import { DisposableGroup } from '@blocksuite/affine/global/disposable';
import { RefNodeSlotsProvider } from '@blocksuite/affine/inlines/reference';
import { focusBlockEnd } from '@blocksuite/affine/shared/commands';
import { getLastNoteBlock } from '@blocksuite/affine/shared/utils';
import {
  ChartPanelIcon,
  CommentIcon,
  ExportIcon,
  FrameIcon,
  PropertyIcon,
  TocIcon,
  TodayIcon,
} from '@blocksuite/icons/rc';
import { Scrollable } from '@nota/component';
import { PageDetailLoading } from '@nota/component/page-detail-skeleton';
import { AIProvider } from '@nota/core/blocksuite/ai';
import type { AffineEditorContainer } from '@nota/core/blocksuite/block-suite-editor';
import { EditorOutlineViewer } from '@nota/core/blocksuite/outline-viewer';
import { AffineErrorBoundary } from '@nota/core/components/affine/affine-error-boundary';
// import { PageAIOnboarding } from '@nota/core/components/affine/ai-onboarding';
import { GlobalPageHistoryModal } from '@nota/core/components/affine/page-history-modal';
import { CommentSidebar } from '@nota/core/components/comment/sidebar';
import { useGuard } from '@nota/core/components/guard';
import { useAppSettingHelper } from '@nota/core/components/hooks/nota/use-app-setting-helper';
import { useRegisterBlocksuiteEditorCommands } from '@nota/core/components/hooks/nota/use-register-blocksuite-editor-commands';
import { useActiveBlocksuiteEditor } from '@nota/core/components/hooks/use-block-suite-editor';
import { PageDetailEditor } from '@nota/core/components/page-detail-editor';
import { WorkspacePropertySidebar } from '@nota/core/components/properties/sidebar';
import { TrashPageFooter } from '@nota/core/components/pure/trash-page-footer';
import {
  activeDocEditor$,
  linkSidebarChat,
} from '@nota/core/components/root-app-sidebar/ai-panel-slot';
import { TopTip } from '@nota/core/components/top-tip';
import { ServerService } from '@nota/core/modules/cloud';
import { DocService } from '@nota/core/modules/doc';
import { type Editor, EditorService } from '@nota/core/modules/editor';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { JournalService } from '@nota/core/modules/journal';
import { PeekViewService } from '@nota/core/modules/peek-view';
import { RecentDocsService } from '@nota/core/modules/quicksearch';
import {
  useIsActiveView,
  ViewHeader,
  ViewService,
  ViewSidebarTab,
  WorkbenchService,
} from '@nota/core/modules/workbench';
import {
  isUserOwnedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { isNewTabTrigger } from '@nota/core/utils';
import { ServerFeature } from '@nota/graphql';
import {
  FrameworkScope,
  useLiveData,
  useService,
  useServices,
} from '@nota/infra';
import track from '@nota/track';
import clsx from 'clsx';
import { nanoid } from 'nanoid';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { PageNotFound } from '../../404';
import * as styles from './detail-page.css';
import { DetailPageHeader } from './detail-page-header';
import { DetailPageWrapper } from './detail-page-wrapper';
import { EditorAdapterPanel } from './tabs/adapter';
import { getContextDocIdFromPathname } from './tabs/chat-panel-session';
import { EditorFramePanel } from './tabs/frame';
import { EditorJournalPanel } from './tabs/journal';
import { EditorOutlinePanel } from './tabs/outline';

const EditorAnalyticsPanel = lazy(() =>
  import('./tabs/analytics').then(m => ({ default: m.EditorAnalyticsPanel }))
);

const MAX_KEEP_ALIVE_PAGES = 4;

interface KeepAlivePoolState {
  // Kept in stable DOM insertion order so switching between cached notes never
  // moves Lit custom elements in the DOM tree.
  mounted: string[];
  // Ordered oldest -> most recently visited for LRU eviction.
  lru: string[];
}

function advanceKeepAlivePool(
  prev: KeepAlivePoolState,
  pageId: string
): KeepAlivePoolState {
  const lru = [...prev.lru.filter(id => id !== pageId), pageId];
  if (prev.mounted.includes(pageId)) {
    return { mounted: prev.mounted, lru };
  }
  const evictId = lru.length > MAX_KEEP_ALIVE_PAGES ? lru.shift() : undefined;
  return {
    mounted: [...prev.mounted.filter(id => id !== evictId), pageId],
    lru,
  };
}

// Keep subscriptions to the global editor atom and command state out of cached notes.
function ActiveEditorBindings({ editor }: { editor: Editor }) {
  useRegisterBlocksuiteEditorCommands(editor, true);
  const [, setActiveBlockSuiteEditor] = useActiveBlocksuiteEditor();
  const editorContainer = useLiveData(editor.editorContainer$);

  useLayoutEffect(() => {
    if (!editorContainer) return;
    setActiveBlockSuiteEditor(editorContainer);
    activeDocEditor$.next(editorContainer);
    return () => {
      setActiveBlockSuiteEditor(current =>
        current === editorContainer ? null : current
      );
      if (activeDocEditor$.value === editorContainer) {
        activeDocEditor$.next(null);
      }
    };
  }, [editorContainer, setActiveBlockSuiteEditor]);

  return <GlobalPageHistoryModal />;
}

const DetailPageImpl = memo(function DetailPageImpl({
  isActive = true,
}: {
  isActive?: boolean;
}) {
  const {
    workbenchService,
    viewService,
    editorService,
    docService,
    workspaceService,
    globalContextService,
  } = useServices({
    WorkbenchService,
    ViewService,
    EditorService,
    DocService,
    WorkspaceService,
    GlobalContextService,
  });
  const workbench = workbenchService.workbench;
  const editor = editorService.editor;
  const view = viewService.view;
  const workspace = workspaceService.workspace;
  const globalContext = globalContextService.globalContext;
  const doc = docService.doc;

  const mode = useLiveData(editor.mode$);

  const isInTrash = useLiveData(
    useMemo(() => doc.meta$.map(meta => meta.trash), [doc])
  );
  const editorContainer = useLiveData(editor.editorContainer$);

  const { appSettings } = useAppSettingHelper();

  const peekView = useService(PeekViewService).peekView;

  const isActiveView = useIsActiveView() && isActive;
  const canFocus = useCallback(
    () =>
      workbench.activeView$.value === view &&
      getContextDocIdFromPathname(
        view.history.location.pathname.replace(/\/+$/, '')
      ) === doc.id,
    [doc.id, view, workbench]
  );

  const featureFlagService = useService(FeatureFlagService);
  const enableAdapterPanel = useLiveData(
    featureFlagService.flags.enable_adapter_panel.$
  );
  const enableViewAnalyticsPanel = useLiveData(
    featureFlagService.flags.enable_view_analytics_panel.$
  );

  const serverService = useService(ServerService);
  const serverConfig = useLiveData(serverService.server.config$);

  // local workspaces store comments in the workspace DB,
  // server-backed ones need server support
  const enableComment =
    isUserOwnedWorkspaceFlavour(workspace.flavour) ||
    serverConfig.features.includes(ServerFeature.Comment);

  useLayoutEffect(() => {
    if (!isActiveView || !editorContainer?.host) return;
    return AIProvider.onEditorChatRequest(editorContainer.host, () => {
      if (!canFocus()) return;
      linkSidebarChat({ docId: doc.id });
      workbench.openSidebar('chat');
    });
  }, [canFocus, doc.id, editorContainer, isActiveView, workbench]);

  useLayoutEffect(() => {
    if (isActiveView) {
      globalContext.docId.set(doc.id);
      globalContext.isDoc.set(true);

      return () => {
        globalContext.docId.set(null);
        globalContext.isDoc.set(false);
      };
    }
    return;
  }, [doc, globalContext, isActiveView]);

  useLayoutEffect(() => {
    if (isActiveView) {
      globalContext.docMode.set(mode);

      return () => {
        globalContext.docMode.set(null);
      };
    }
    return;
  }, [doc, globalContext, isActiveView, mode]);

  useLayoutEffect(() => {
    if (isActiveView) {
      globalContext.isTrashDoc.set(!!isInTrash);

      return () => {
        globalContext.isTrashDoc.set(null);
      };
    }
    return;
  }, [globalContext, isActiveView, isInTrash]);

  const journalService = useService(JournalService);
  const isJournal = !!useLiveData(
    useMemo(() => journalService.journalDate$(doc.id), [journalService, doc.id])
  );

  const initialized = useRef(false);
  const onLoad = useCallback(
    (editorContainer: AffineEditorContainer) => {
      const std = editorContainer.std;
      const disposable = new DisposableGroup();
      const firstLoad = !initialized.current;
      initialized.current = true;

      // Check if journal and handle accordingly to set focus on input block.
      if (isJournal && firstLoad && canFocus()) {
        const rafId = requestAnimationFrame(() => {
          try {
            const selector = editor.selector$.value;
            if (
              !editorContainer.isConnected ||
              !canFocus() ||
              selector?.blockIds?.length ||
              selector?.commentId
            ) {
              return;
            }
            const page = editorContainer.page;
            const note = getLastNoteBlock(page);
            const std = editorContainer.std;
            if (note) {
              const lastBlock = note.lastChild();
              if (lastBlock) {
                const focusBlock = std.view.getBlock(lastBlock.id) ?? undefined;
                std.command.exec(focusBlockEnd, { focusBlock, force: true });
                return;
              }
            }
            std.command.exec(focusBlockEnd, { force: true });
          } catch (error) {
            console.error('Failed to focus journal body', error);
          }
        });
        disposable.add(() => cancelAnimationFrame(rafId));
      }
      if (std) {
        const refNodeSlots = std.getOptional(RefNodeSlotsProvider);
        if (refNodeSlots) {
          disposable.add(
            // the event should not be emitted by AffineReference
            refNodeSlots.docLinkClicked.subscribe(
              ({ pageId, params, openMode, event, host }) => {
                if (host !== editorContainer.host || !canFocus()) {
                  return;
                }
                openMode ??=
                  event && isNewTabTrigger(event)
                    ? 'open-in-new-tab'
                    : 'open-in-active-view';

                if (openMode === 'open-in-new-view') {
                  track.doc.editor.toolbar.openInSplitView();
                } else if (openMode === 'open-in-center-peek') {
                  track.doc.editor.toolbar.openInPeekView();
                } else if (openMode === 'open-in-new-tab') {
                  track.doc.editor.toolbar.openInNewTab();
                }

                if (openMode !== 'open-in-center-peek') {
                  const at = (() => {
                    if (openMode === 'open-in-active-view') {
                      return 'active';
                    }
                    // split view is only supported on electron
                    if (openMode === 'open-in-new-view') {
                      return BUILD_CONFIG.isElectron ? 'tail' : 'new-tab';
                    }
                    if (openMode === 'open-in-new-tab') {
                      return 'new-tab';
                    }
                    return 'active';
                  })();
                  workbench.openDoc(
                    {
                      docId: pageId,
                      mode: params?.mode,
                      blockIds: params?.blockIds,
                      elementIds: params?.elementIds,
                      refreshKey: nanoid(),
                    },
                    {
                      at: at,
                      show: true,
                    }
                  );
                } else {
                  peekView
                    .open({
                      docRef: {
                        docId: pageId,
                      },
                      ...params,
                    })
                    .catch(console.error);
                }
              }
            )
          );
        }
      }

      const unbind = editor.bindEditorContainer(
        editorContainer,
        firstLoad ? editorContainer.docTitle : null,
        scrollViewportRef.current,
        canFocus
      );

      return () => {
        unbind();
        disposable.dispose();
      };
    },
    [canFocus, editor, workbench, peekView, isJournal]
  );

  const [hasScrollTop, setHasScrollTop] = useState(false);

  const openOutlinePanel = useCallback(() => {
    workbench.openSidebar();
    view.activeSidebarTab('outline');
  }, [workbench, view]);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const wasActiveRef = useRef(isActive);

  // Restore saved scroll position when a cached keep-alive page becomes visible
  // again (Chromium resets scrollTop to 0 when toggling display: none).
  useLayoutEffect(() => {
    const becameActive = isActive && !wasActiveRef.current;
    wasActiveRef.current = isActive;
    if (
      becameActive &&
      mode === 'page' &&
      scrollViewportRef.current &&
      editor.scrollPosition.page !== null
    ) {
      scrollViewportRef.current.scrollTop = editor.scrollPosition.page;
      setHasScrollTop(editor.scrollPosition.page > 0);
    }
  }, [editor, isActive, mode]);

  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!isActive) return;
      const scrollTop = e.currentTarget.scrollTop;

      const hasScrollTop = scrollTop > 0;
      setHasScrollTop(hasScrollTop);
    },
    [isActive]
  );

  const [dragging, setDragging] = useState(false);

  const canEdit = useGuard('Doc_Update', doc.id);

  const locked = useLiveData(doc.locked$);

  const readonly = !canEdit || isInTrash || locked;

  return (
    <FrameworkScope scope={editor.scope}>
      {isActive ? (
        <ViewHeader>
          <DetailPageHeader
            page={doc.blockSuiteDoc}
            workspace={workspace}
            onDragging={setDragging}
          />
        </ViewHeader>
      ) : null}
      <div
        className={styles.mainContainer}
        data-editor-active={isActiveView}
        data-dynamic-top-border={BUILD_CONFIG.isElectron}
        data-has-scroll-top={hasScrollTop}
      >
        {/* Add a key to force rerender when page changed, to avoid error boundary persisting. */}
        <AffineErrorBoundary key={doc.id}>
          <TopTip pageId={doc.id} workspace={workspace} />
          <Scrollable.Root>
            <Scrollable.Viewport
              onScroll={handleScroll}
              ref={scrollViewportRef}
              data-dragging={dragging}
              className={clsx(
                'affine-page-viewport',
                styles.affineDocViewport,
                styles.editorContainer,
                { [styles.pageModeViewportContentBox]: mode === 'page' }
              )}
            >
              <PageDetailEditor
                active={isActiveView}
                onLoad={isActive ? onLoad : undefined}
                readonly={readonly}
              />
            </Scrollable.Viewport>
            <Scrollable.Scrollbar
              className={clsx({
                [styles.scrollbar]: !appSettings.clientBorder,
              })}
            />
          </Scrollable.Root>
          {isActive ? (
            <EditorOutlineViewer
              editor={editorContainer?.host ?? null}
              show={mode === 'page'}
              openOutlinePanel={openOutlinePanel}
            />
          ) : null}
        </AffineErrorBoundary>
        {isInTrash ? <TrashPageFooter /> : null}
      </div>

      {isActive ? (
        <>
          <ViewSidebarTab tabId="properties" icon={<PropertyIcon />}>
            <Scrollable.Root className={styles.sidebarScrollArea}>
              <Scrollable.Viewport>
                <WorkspacePropertySidebar />
              </Scrollable.Viewport>
              <Scrollable.Scrollbar />
            </Scrollable.Root>
          </ViewSidebarTab>

          <ViewSidebarTab tabId="journal" icon={<TodayIcon />}>
            <Scrollable.Root className={styles.sidebarScrollArea}>
              <Scrollable.Viewport>
                <EditorJournalPanel />
              </Scrollable.Viewport>
              <Scrollable.Scrollbar />
            </Scrollable.Root>
          </ViewSidebarTab>

          <ViewSidebarTab tabId="outline" icon={<TocIcon />}>
            <Scrollable.Root className={styles.sidebarScrollArea}>
              <Scrollable.Viewport>
                <EditorOutlinePanel editor={editorContainer?.host ?? null} />
              </Scrollable.Viewport>
              <Scrollable.Scrollbar />
            </Scrollable.Root>
          </ViewSidebarTab>

          <ViewSidebarTab tabId="frame" icon={<FrameIcon />}>
            <Scrollable.Root className={styles.sidebarScrollArea}>
              <Scrollable.Viewport>
                <EditorFramePanel editor={editorContainer?.host ?? null} />
              </Scrollable.Viewport>
              <Scrollable.Scrollbar />
            </Scrollable.Root>
          </ViewSidebarTab>

          {enableAdapterPanel && (
            <ViewSidebarTab tabId="adapter" icon={<ExportIcon />}>
              <Scrollable.Root className={styles.sidebarScrollArea}>
                <Scrollable.Viewport>
                  <EditorAdapterPanel host={editorContainer?.host ?? null} />
                </Scrollable.Viewport>
              </Scrollable.Root>
            </ViewSidebarTab>
          )}

          {enableComment && (
            <ViewSidebarTab tabId="comment" icon={<CommentIcon />}>
              <Scrollable.Root className={styles.sidebarScrollArea}>
                <Scrollable.Viewport>
                  <CommentSidebar />
                </Scrollable.Viewport>
                <Scrollable.Scrollbar />
              </Scrollable.Root>
            </ViewSidebarTab>
          )}

          {workspace.flavour === 'nota-cloud' && enableViewAnalyticsPanel && (
            <ViewSidebarTab tabId="analytics" icon={<ChartPanelIcon />}>
              <Scrollable.Root className={styles.sidebarScrollArea}>
                <Scrollable.Viewport>
                  <Suspense fallback={null}>
                    <EditorAnalyticsPanel
                      workspaceId={workspace.id}
                      docId={doc.id}
                    />
                  </Suspense>
                </Scrollable.Viewport>
                <Scrollable.Scrollbar />
              </Scrollable.Root>
            </ViewSidebarTab>
          )}

          {isActiveView ? <ActiveEditorBindings editor={editor} /> : null}
        </>
      ) : null}
      {/* FIXME: wait for better ai, <PageAIOnboarding /> */}
    </FrameworkScope>
  );
});

const DetailPageSlot = memo(function DetailPageSlot({
  pageId,
  isActive,
  onEvict,
}: {
  pageId: string;
  isActive: boolean;
  onEvict: (pageId: string) => void;
}) {
  const canAccess = useGuard('Doc_Read', pageId);
  const handleDocMissing = useCallback(() => {
    if (!isActive) {
      onEvict(pageId);
    }
  }, [isActive, onEvict, pageId]);

  return (
    <div
      style={isActive ? { display: 'contents' } : { display: 'none' }}
      inert={!isActive}
      aria-hidden={!isActive || undefined}
      data-keep-alive-page-id={pageId}
      data-keep-alive-active={isActive ? 'true' : 'false'}
    >
      <DetailPageWrapper
        pageId={pageId}
        canAccess={canAccess}
        active={isActive}
        onDocMissing={handleDocMissing}
        skeleton={<PageDetailLoading />}
        notFound={<PageNotFound noPermission />}
      >
        <DetailPageImpl isActive={isActive} />
      </DetailPageWrapper>
    </div>
  );
});

const DetailPagePool = ({ pageId }: { pageId?: string }) => {
  const [pool, setPool] = useState<KeepAlivePoolState>(() => ({
    mounted: pageId ? [pageId] : [],
    lru: pageId ? [pageId] : [],
  }));

  if (pageId && pool.lru.at(-1) !== pageId) {
    setPool(advanceKeepAlivePool(pool, pageId));
  }

  const handleEvict = useCallback((evictId: string) => {
    setPool(prev => {
      if (!prev.mounted.includes(evictId)) {
        return prev;
      }
      return {
        ...prev,
        mounted: prev.mounted.filter(id => id !== evictId),
        lru: prev.lru.filter(id => id !== evictId),
      };
    });
  }, []);

  return (
    <>
      {pool.mounted.map(slotPageId => (
        <DetailPageSlot
          key={slotPageId}
          pageId={slotPageId}
          isActive={slotPageId === pageId}
          onEvict={handleEvict}
        />
      ))}
    </>
  );
};

const DetailPage = ({ pageId }: { pageId?: string }) => {
  const recentPages = useService(RecentDocsService);
  const workspace = useService(WorkspaceService).workspace;
  const view = useService(ViewService).view;

  useEffect(() => {
    if (pageId) {
      localStorage.setItem('last_page_id', pageId);
      recentPages.addRecentDoc(pageId);
    }
  }, [pageId, recentPages]);

  return <DetailPagePool key={`${workspace.id}:${view.id}`} pageId={pageId} />;
};

export const handle = { DetailPage };
