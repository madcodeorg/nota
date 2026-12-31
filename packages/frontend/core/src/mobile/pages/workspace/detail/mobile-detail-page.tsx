import { DisposableGroup } from '@blocksuite/affine/global/disposable';
import { IS_IOS, IS_IPAD } from '@blocksuite/affine/global/env';
import { RefNodeSlotsProvider } from '@blocksuite/affine/inlines/reference';
import { EdgelessIcon, PageIcon } from '@blocksuite/icons/rc';
import { Button, IconButton, SafeArea } from '@nota/component';
import { PageDetailLoading } from '@nota/component/page-detail-skeleton';
import type { AffineEditorContainer } from '@nota/core/blocksuite/block-suite-editor';
import { AffineErrorBoundary } from '@nota/core/components/affine/affine-error-boundary';
import { useGuard } from '@nota/core/components/guard';
import { useActiveBlocksuiteEditor } from '@nota/core/components/hooks/use-block-suite-editor';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import { PageDetailEditor } from '@nota/core/components/page-detail-editor';
import { DetailPageWrapper } from '@nota/core/desktop/pages/workspace/detail-page/detail-page-wrapper';
import { NavigationBackButton } from '@nota/core/mobile/components/navigation-back';
import { PageHeader } from '@nota/core/mobile/components/page-header';
import { useTabletShell } from '@nota/core/mobile/hooks/use-tablet-layout';
import { AIButtonService } from '@nota/core/modules/ai-button';
import { DocService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { EditorService } from '@nota/core/modules/editor';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { JournalService } from '@nota/core/modules/journal';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { ViewService } from '@nota/core/modules/workbench/services/view';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { i18nTime } from '@nota/i18n';
import {
  FrameworkScope,
  useLiveData,
  useService,
  useServices,
} from '@nota/infra';
import clsx from 'clsx';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useParams } from 'react-router-dom';

import { AppTabs } from '../../../components/app-tabs';
import * as styles from './mobile-detail-page.css';
import { PageHeaderMenuButton } from './page-header-more-button';
import { PageHeaderShareButton } from './page-header-share-button';

const JournalConflictBlock = lazy(() =>
  import('./journal-conflict-block').then(m => ({
    default: m.JournalConflictBlock,
  }))
);
const JournalDatePicker = lazy(() =>
  import('./journal-date-picker').then(m => ({
    default: m.JournalDatePicker,
  }))
);

const DetailPageImpl = () => {
  const {
    editorService,
    docService,
    workspaceService,
    globalContextService,
    featureFlagService,
    aIButtonService,
  } = useServices({
    WorkbenchService,
    ViewService,
    EditorService,
    DocService,
    WorkspaceService,
    GlobalContextService,
    FeatureFlagService,
    AIButtonService,
  });
  const editor = editorService.editor;
  const workspace = workspaceService.workspace;
  const docCollection = workspace.docCollection;
  const globalContext = globalContextService.globalContext;
  const doc = docService.doc;

  const mode = useLiveData(editor.mode$);

  const isInTrash = useLiveData(
    useMemo(() => doc.meta$.map(meta => meta.trash), [doc.meta$])
  );
  const { openPage, jumpToPageBlock } = useNavigateHelper();
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);

  const editorContainer = useLiveData(editor.editorContainer$);

  const enableKeyboardToolbar =
    featureFlagService.flags.enable_mobile_keyboard_toolbar.value;
  const enableEdgelessEditing =
    featureFlagService.flags.enable_mobile_edgeless_editing.value;
  const enableAIButton = useLiveData(
    featureFlagService.flags.enable_mobile_ai_button.$
  );

  // TODO(@eyhn): remove jotai here
  const [_, setActiveBlockSuiteEditor] = useActiveBlocksuiteEditor();

  useEffect(() => {
    setActiveBlockSuiteEditor(editorContainer);
  }, [editorContainer, setActiveBlockSuiteEditor]);

  useEffect(() => {
    globalContext.docId.set(doc.id);
    globalContext.isDoc.set(true);

    return () => {
      globalContext.docId.set(null);
      globalContext.isDoc.set(false);
    };
  }, [doc, globalContext]);

  useEffect(() => {
    globalContext.docMode.set(mode);

    return () => {
      globalContext.docMode.set(null);
    };
  }, [doc, globalContext, mode]);

  useEffect(() => {
    if (!enableAIButton) return;
    aIButtonService.presentAIButton(true);

    return () => {
      aIButtonService.presentAIButton(false);
    };
  }, [aIButtonService, enableAIButton]);

  useEffect(() => {
    globalContext.isTrashDoc.set(!!isInTrash);

    return () => {
      globalContext.isTrashDoc.set(null);
    };
  }, [globalContext, isInTrash]);

  const onLoad = useCallback(
    (editorContainer: AffineEditorContainer) => {
      // provide page mode and updated date to blocksuite
      const refNodeService =
        editorContainer.std.getOptional(RefNodeSlotsProvider);
      const disposable = new DisposableGroup();
      if (refNodeService) {
        disposable.add(
          refNodeService.docLinkClicked.subscribe(({ pageId, params }) => {
            if (params) {
              const { mode, blockIds, elementIds } = params;
              return jumpToPageBlock(
                docCollection.id,
                pageId,
                mode,
                blockIds,
                elementIds
              );
            }

            return openPage(docCollection.id, pageId);
          })
        );
      }

      editor.bindEditorContainer(
        editorContainer,
        (editorContainer as any).docTitle, // set from proxy
        scrollViewportRef.current
      );

      return () => {
        disposable.dispose();
      };
    },
    [docCollection.id, editor, jumpToPageBlock, openPage]
  );

  const { isTablet } = useTabletShell();
  const canEdit = useGuard('Doc_Update', doc.id);

  const readonly =
    !canEdit ||
    isInTrash ||
    (!isTablet && !enableKeyboardToolbar) ||
    (mode === 'edgeless' && !enableEdgelessEditing && !isTablet);

  return (
    <FrameworkScope scope={editor.scope}>
      <div className={styles.mainContainer}>
        <div
          data-mode={mode}
          data-keyboard-scroll-container={
            isTablet && mode === 'page' ? true : undefined
          }
          ref={scrollViewportRef}
          className={clsx(
            'affine-page-viewport',
            styles.affineDocViewport,
            styles.editorContainer
          )}
        >
          {/* Add a key to force rerender when page changed, to avoid error boundary persisting. */}
          <AffineErrorBoundary key={doc.id} className={styles.errorBoundary}>
            <PageDetailEditor onLoad={onLoad} readonly={readonly} />
          </AffineErrorBoundary>
        </div>
      </div>
    </FrameworkScope>
  );
};

const DetailNotFound = ({ back }: { back: boolean }) => {
  const { isTablet } = useTabletShell();
  const workbench = useService(WorkbenchService).workbench;
  return (
    <>
      <PageHeader
        back={back && !isTablet}
        className={clsx(styles.header, isTablet && styles.headerTablet)}
      />
      <div className={styles.notFoundState} data-testid="mobile-doc-not-found">
        <div className={styles.notFoundTitle}>Page not found</div>
        <div className={styles.notFoundDescription}>
          This page may have been deleted or moved.
        </div>
        <Button variant="primary" onClick={() => workbench.open('/home')}>
          Back to Home
        </Button>
      </div>
    </>
  );
};

const DetailSkeleton = ({
  journal,
  back,
}: {
  journal: boolean;
  back: boolean;
}) => {
  const { isTablet } = useTabletShell();
  const actionsInTabs = !journal && !isTablet;
  return (
    <>
      {actionsInTabs ? (
        <SafeArea top className={styles.noteSafeArea} />
      ) : (
        <PageHeader
          className={clsx(styles.header, isTablet && styles.headerTablet)}
        />
      )}
      <PageDetailLoading />
      {actionsInTabs ? (
        <AppTabs leadingAction={back && <NavigationBackButton />} />
      ) : null}
    </>
  );
};
const notFound = <DetailNotFound back={false} />;
const notFoundWithBack = <DetailNotFound back />;

const EMPTY_JOURNAL_DATES = new Set<string | null | undefined>();

const checkShowTitle = (target?: EventTarget | null) => {
  if (target instanceof HTMLElement && target.scrollTop > 0) {
    return target.scrollTop >= 158;
  }
  return window.scrollY >= 158;
};

const TabletModeToggleButton = () => {
  const { isTablet } = useTabletShell();
  const doc = useService(DocService).doc;
  const editor = useService(EditorService).editor;
  const mode = useLiveData(editor.mode$);
  const canEdit = useGuard('Doc_Update', doc?.id);
  const isInTrash = useLiveData(
    useMemo(() => editor.doc.meta$.map(meta => meta.trash), [editor.doc.meta$])
  );

  const toggleMode = useCallback(() => {
    const nextMode = mode === 'page' ? 'edgeless' : 'page';
    editor.setMode(nextMode);
    editor.doc.setPrimaryMode(nextMode);
  }, [editor, mode]);

  if (!isTablet || !canEdit || isInTrash) {
    return null;
  }

  return (
    <IconButton
      size={24}
      icon={mode === 'page' ? <EdgelessIcon /> : <PageIcon />}
      aria-label={mode === 'page' ? 'Switch to Whiteboard' : 'Switch to Page'}
      data-testid="tablet-mode-toggle"
      onClick={toggleMode}
    />
  );
};

const HeaderScrollTitle = ({
  pageId,
  date,
}: {
  pageId: string;
  date?: string;
}) => {
  const docDisplayMetaService = useService(DocDisplayMetaService);
  const title = useLiveData(
    useMemo(
      () => (date ? null : docDisplayMetaService.title$(pageId)),
      [date, docDisplayMetaService, pageId]
    )
  );
  const [showTitle, setShowTitle] = useState(() =>
    date ? true : checkShowTitle()
  );

  useEffect(() => {
    if (date) {
      setShowTitle(true);
      return;
    }
    let rafId = 0;
    let lastTarget: EventTarget | null = null;
    const onScroll = (event: Event) => {
      lastTarget = event.target;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setShowTitle(checkShowTitle(lastTarget));
      });
    };
    document.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [date]);

  return (
    <span data-show={!!date || showTitle} className={styles.headerTitle}>
      {date ? i18nTime(date, { absolute: { accuracy: 'month' } }) : title}
    </span>
  );
};

const MobileDetailPage = ({
  pageId,
  date,
}: {
  pageId: string;
  date?: string;
}) => {
  const { isTablet } = useTabletShell();
  const journalService = useService(JournalService);
  const workbench = useService(WorkbenchService).workbench;

  const canAccess = useGuard('Doc_Read', pageId);

  const allJournalDates = useLiveData(
    date ? journalService.allJournalDates$ : null
  );

  const location = useLiveData(workbench.location$);
  const fromTab = location.search.includes('fromTab');
  const actionsInTabs = !isTablet && !date;
  const pageActions = useMemo(
    () => (
      <>
        <PageHeaderShareButton />
        <PageHeaderMenuButton />
      </>
    ),
    []
  );

  const handleDateChange = useCallback(
    (date: string) => {
      const docs = journalService.journalsByDate$(date).value;
      if (docs.length > 0) {
        workbench.openDoc(
          { docId: docs[0].id, fromTab: fromTab ? 'true' : undefined },
          { replaceHistory: true }
        );
      } else {
        workbench.open(`/journals?date=${date}`);
      }
    },
    [fromTab, journalService, workbench]
  );

  return (
    <div className={styles.root}>
      <DetailPageWrapper
        skeleton={<DetailSkeleton journal={!!date} back={!fromTab && !date} />}
        notFound={date ? notFound : notFoundWithBack}
        pageId={pageId}
        canAccess={canAccess}
      >
        {actionsInTabs ? (
          <SafeArea top className={styles.noteSafeArea} />
        ) : (
          <PageHeader
            back={!fromTab && !isTablet}
            collapseWhileTyping={IS_IOS && !IS_IPAD}
            className={clsx(styles.header, isTablet && styles.headerTablet)}
            contentClassName={styles.headerContent}
            suffix={
              <>
                <TabletModeToggleButton />
                {pageActions}
              </>
            }
            bottom={
              date ? (
                <Suspense fallback={null}>
                  <JournalDatePicker
                    date={date}
                    onChange={handleDateChange}
                    withDotDates={allJournalDates ?? EMPTY_JOURNAL_DATES}
                    className={styles.journalDatePicker}
                  />
                </Suspense>
              ) : null
            }
            bottomSpacer={94}
          >
            <HeaderScrollTitle pageId={pageId} date={date} />
          </PageHeader>
        )}
        {date ? (
          <Suspense fallback={null}>
            <JournalConflictBlock date={date} />
          </Suspense>
        ) : null}
        <DetailPageImpl />
        <AppTabs
          leadingAction={actionsInTabs && !fromTab && <NavigationBackButton />}
          trailingActions={actionsInTabs && pageActions}
        />
      </DetailPageWrapper>
    </div>
  );
};

export const Component = () => {
  const journalService = useService(JournalService);
  const params = useParams();
  const pageId = params.pageId;
  const journalDate = useLiveData(
    useMemo(
      () => journalService.journalDate$(pageId ?? ''),
      [journalService, pageId]
    )
  );

  if (!pageId) {
    return null;
  }

  return <MobileDetailPage pageId={pageId} date={journalDate} />;
};
