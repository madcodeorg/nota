import type { Store } from '@blocksuite/affine/store';
import { LockIcon } from '@blocksuite/icons/rc';
import {
  Divider,
  DragHandle,
  IconButton,
  type InlineEditHandle,
  observeResize,
  Tooltip,
  useDraggable,
} from '@nota/component';
import { FavoriteButton } from '@nota/core/blocksuite/block-suite-header/favorite';
import { InfoButton } from '@nota/core/blocksuite/block-suite-header/info';
import { JournalWeekDatePicker } from '@nota/core/blocksuite/block-suite-header/journal/date-picker';
import { JournalTodayButton } from '@nota/core/blocksuite/block-suite-header/journal/today-button';
import { PageHeaderMenuButton } from '@nota/core/blocksuite/block-suite-header/menu';
import { DetailPageHeaderPresentButton } from '@nota/core/blocksuite/block-suite-header/present/detail-header-present-button';
import { BlocksuiteHeaderTitle } from '@nota/core/blocksuite/block-suite-header/title';
import { EditorModeSwitch } from '@nota/core/blocksuite/block-suite-mode-switch';
import { useGuard } from '@nota/core/components/guard';
import { useRegisterCopyLinkCommands } from '@nota/core/components/hooks/nota/use-register-copy-link-commands';
import { HeaderDivider } from '@nota/core/components/pure/header';
import { DocService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { EditorService } from '@nota/core/modules/editor';
import { JournalService } from '@nota/core/modules/journal';
import { DocReminderIndicator } from '@nota/core/modules/reminders/views/reminder-menu';
import { SharePageButton } from '@nota/core/modules/share-menu';
import { TemplateDocService } from '@nota/core/modules/template-doc';
import {
  ViewIcon,
  ViewTitle,
  WorkbenchService,
} from '@nota/core/modules/workbench';
import type { Workspace } from '@nota/core/modules/workspace';
import type { AffineDNDData } from '@nota/core/types/dnd';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';
import { track } from '@nota/track';
import clsx from 'clsx';
import {
  forwardRef,
  type HTMLAttributes,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { LuPanelLeft } from 'react-icons/lu';

import * as styles from './detail-page-header.css';
import { PageBreadcrumbs } from './page-breadcrumbs';
import { useDetailPageHeaderResponsive } from './use-header-responsive';

const Header = forwardRef<
  HTMLDivElement,
  {
    children: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
  }
>(({ children, style, className }, ref) => {
  return (
    <div data-testid="header" style={style} className={className} ref={ref}>
      {children}
    </div>
  );
});

Header.displayName = 'forwardRef(Header)';

const TemplateMark = memo(function TemplateMark({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  const t = useI18n();
  const doc = useService(DocService).doc;
  const templateDocService = useService(TemplateDocService);
  const isTemplate = useLiveData(templateDocService.list.isTemplate$(doc.id));

  if (!isTemplate) return null;

  return (
    <div className={clsx(styles.templateMark, className)} {...props}>
      {t['Template']()}
    </div>
  );
});

const LockedMark = memo(function LockedMark() {
  const doc = useService(DocService).doc;
  const locked = useLiveData(doc.locked$);
  const canEdit = useGuard('Doc_Update', doc.id);

  if (!locked) return null;

  return (
    <Tooltip content={canEdit ? 'Locked. Click to unlock.' : 'Locked'}>
      <button
        type="button"
        className={styles.lockedMark}
        disabled={!canEdit}
        onClick={() => doc.setLocked(false)}
        data-testid="page-locked-mark"
      >
        <LockIcon />
        Locked
      </button>
    </Tooltip>
  );
});

const PageDetailsButton = () => {
  const workbench = useService(WorkbenchService).workbench;
  return (
    <IconButton
      size={18}
      tooltip="Page details"
      aria-label="Page details"
      data-testid="sidebar-rail-page"
      onClick={() => workbench.openSidebar()}
    >
      <LuPanelLeft aria-hidden />
    </IconButton>
  );
};

interface PageHeaderProps {
  page: Store;
  workspace: Workspace;
}
export function JournalPageHeader({ page, workspace }: PageHeaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    return observeResize(container, entry => {
      setContainerWidth(entry.contentRect.width);
    });
  }, []);

  const { hideShare, hideToday } =
    useDetailPageHeaderResponsive(containerWidth);

  const docDisplayMetaService = useService(DocDisplayMetaService);
  const i18n = useI18n();
  const title = i18n.t(useLiveData(docDisplayMetaService.title$(page.id)));

  return (
    <Header className={styles.header} ref={containerRef}>
      <ViewTitle title={title} />
      <ViewIcon icon="journal" />
      <EditorModeSwitch />
      <div className={styles.journalWeekPicker}>
        <JournalWeekDatePicker page={page} />
      </div>
      <TemplateMark className={styles.journalTemplateMark} />
      <LockedMark />
      <DocReminderIndicator docId={page.id} />
      {hideToday ? null : <JournalTodayButton />}
      <HeaderDivider />
      <PageDetailsButton />
      <PageHeaderMenuButton
        isJournal
        page={page}
        containerWidth={containerWidth}
      />
      {page && !hideShare ? (
        <SharePageButton workspace={workspace} page={page} />
      ) : null}
    </Header>
  );
}

export function NormalPageHeader({ page, workspace }: PageHeaderProps) {
  const titleInputHandleRef = useRef<InlineEditHandle>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    return observeResize(container, entry => {
      setContainerWidth(entry.contentRect.width);
    });
  }, []);

  const { hideCollect, hideShare, hidePresent, showDivider } =
    useDetailPageHeaderResponsive(containerWidth);

  const onRename = useCallback(() => {
    setTimeout(
      () => titleInputHandleRef.current?.triggerEdit(),
      500 /* wait for menu animation end */
    );
  }, []);

  const docDisplayMetaService = useService(DocDisplayMetaService);
  const i18n = useI18n();
  const title = i18n.t(useLiveData(docDisplayMetaService.title$(page.id)));

  const editor = useService(EditorService).editor;
  const currentMode = useLiveData(editor.mode$);

  return (
    <Header className={styles.header} ref={containerRef}>
      <ViewTitle title={title} />
      <ViewIcon icon={currentMode ?? 'page'} />
      <EditorModeSwitch />
      <PageBreadcrumbs pageId={page.id} />
      <BlocksuiteHeaderTitle inputHandleRef={titleInputHandleRef} />
      <TemplateMark />
      <LockedMark />
      <DocReminderIndicator docId={page.id} />
      <div className={styles.iconButtonContainer}>
        {hideCollect ? null : (
          <>
            <FavoriteButton pageId={page?.id} />
            <InfoButton docId={page.id} />
          </>
        )}
        <PageDetailsButton />
        <PageHeaderMenuButton
          rename={onRename}
          page={page}
          containerWidth={containerWidth}
        />
      </div>

      <div className={styles.spacer} />

      {!hidePresent ? <DetailPageHeaderPresentButton /> : null}

      {page && !hideShare ? (
        <SharePageButton workspace={workspace} page={page} />
      ) : null}

      {showDivider ? (
        <Divider orientation="vertical" style={{ height: 20, marginLeft: 4 }} />
      ) : null}
    </Header>
  );
}

export function DetailPageHeader(
  props: PageHeaderProps & {
    onDragging?: (dragging: boolean) => void;
  }
) {
  const { page, workspace, onDragging } = props;
  const journalService = useService(JournalService);
  const isJournal = !!useLiveData(journalService.journalDate$(page.id));
  const isInTrash = page.meta?.trash;

  useRegisterCopyLinkCommands({
    workspaceMeta: workspace.meta,
    docId: page.id,
  });

  const { dragRef, dragging, CustomDragPreview } =
    useDraggable<AffineDNDData>(() => {
      return {
        data: {
          from: {
            at: 'doc-detail:header',
            docId: page.id,
          },
          entity: {
            type: 'doc',
            id: page.id,
          },
        },
        canDrag: args => {
          // hack for preventing drag when editing the page title
          const editingElement =
            args.element.contains(document.activeElement) &&
            document.activeElement?.tagName === 'INPUT';
          return !editingElement;
        },
        onDragStart: () => {
          track.$.header.$.dragStart();
        },
        dragPreviewPosition: 'pointer-outside',
      };
    }, [page.id]);

  const inner =
    isJournal && !isInTrash ? (
      <JournalPageHeader {...props} />
    ) : (
      <NormalPageHeader {...props} />
    );

  useEffect(() => {
    onDragging?.(dragging);
  }, [dragging, onDragging]);

  return (
    <>
      <div className={styles.root} ref={dragRef} data-dragging={dragging}>
        <DragHandle dragging={dragging} className={styles.dragHandle} />
        {inner}
      </div>
      <CustomDragPreview>
        <div className={styles.dragPreview}>{inner}</div>
      </CustomDragPreview>
    </>
  );
}
