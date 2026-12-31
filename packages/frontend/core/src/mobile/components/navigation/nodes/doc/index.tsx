import { Loading } from '@nota/component';
import { Guard } from '@nota/core/components/guard';
import type { NodeOperation } from '@nota/core/desktop/components/navigation-panel';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { DocsSearchService } from '@nota/core/modules/docs-search';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { NavigationPanelService } from '@nota/core/modules/navigation-panel';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import {
  LiveData,
  MANUALLY_STOP,
  useLiveData,
  useService,
  useServices,
} from '@nota/infra';
import { memo, useCallback, useLayoutEffect, useMemo, useState } from 'react';

import { preloadMobileDetailPage } from '../../../../utils/preload-doc';
import { AddItemPlaceholder } from '../../layouts/add-item-placeholder';
import { NavigationPanelTreeNode } from '../../tree/node';
import {
  useNavigationPanelDocNodeOperations,
  useNavigationPanelDocNodeOperationsMenu,
} from './operations';
import * as styles from './styles.css';

export const NavigationPanelDocNode = memo(function NavigationPanelDocNode({
  docId,
  isLinked,
  operations: additionalOperations,
  parentPath,
}: {
  docId: string;
  isLinked?: boolean;
  operations?: NodeOperation[];
  parentPath: string[];
}) {
  const t = useI18n();
  const {
    docsSearchService,
    docsService,
    globalContextService,
    docDisplayMetaService,
    featureFlagService,
    workspaceService,
  } = useServices({
    DocsSearchService,
    WorkspaceService,
    DocsService,
    GlobalContextService,
    DocDisplayMetaService,
    FeatureFlagService,
  });
  const navigationPanelService = useService(NavigationPanelService);
  const active = useLiveData(
    useMemo(
      () =>
        globalContextService.globalContext.docId.$.selector(id => id === docId),
      [docId, globalContextService]
    )
  );
  const path = useMemo(
    () => [...parentPath, `doc-${docId}`],
    [parentPath, docId]
  );
  const collapsed = useLiveData(
    useMemo(
      () => navigationPanelService.collapsed$(path),
      [navigationPanelService, path]
    )
  );
  const setCollapsed = useCallback(
    (value: boolean) => {
      navigationPanelService.setCollapsed(path, value);
    },
    [navigationPanelService, path]
  );

  const docRecord = useLiveData(
    useMemo(() => docsService.list.doc$(docId), [docId, docsService.list])
  );
  const DocIcon = useLiveData(
    useMemo(
      () =>
        docDisplayMetaService.icon$(docId, {
          reference: isLinked,
        }),
      [docDisplayMetaService, docId, isLinked]
    )
  );

  const docTitle = useLiveData(
    useMemo(
      () => docDisplayMetaService.title$(docId),
      [docDisplayMetaService, docId]
    )
  );
  const isInTrash = useLiveData(docRecord?.trash$);
  const enableEmojiIcon = useLiveData(
    featureFlagService.flags.enable_emoji_doc_icon.$
  );

  const Icon = useCallback(
    ({ className }: { className?: string }) => (
      <DocIcon className={className} />
    ),
    [DocIcon]
  );

  const children = useLiveData(
    useMemo(
      () =>
        collapsed
          ? null
          : LiveData.from(docsSearchService.watchRefsFrom(docId), null),
      [collapsed, docsSearchService, docId]
    )
  );

  const [referencesLoading, setReferencesLoading] = useState(true);
  useLayoutEffect(() => {
    if (collapsed) {
      return;
    }
    const abortController = new AbortController();
    const undoSync = workspaceService.workspace.engine.doc.addPriority(
      docId,
      10
    );
    const undoIndexer = docsSearchService.indexer.addPriority(docId, 10);
    docsSearchService.indexer
      .waitForDocCompleted(docId, abortController.signal)
      .then(() => {
        setReferencesLoading(false);
      })
      .catch(err => {
        if (err !== MANUALLY_STOP) {
          console.error(err);
        }
      });
    return () => {
      undoSync();
      undoIndexer();
      abortController.abort(MANUALLY_STOP);
    };
  }, [docId, docsSearchService, workspaceService, collapsed]);

  const workspaceDialogService = useService(WorkspaceDialogService);
  const option = useMemo(
    () => ({
      openInfoModal: () => workspaceDialogService.open('doc-info', { docId }),
      openNodeCollapsed: () => setCollapsed(false),
    }),
    [docId, setCollapsed, workspaceDialogService]
  );
  const operations = useNavigationPanelDocNodeOperationsMenu(docId, option);
  const { handleAddLinkedPage } = useNavigationPanelDocNodeOperations(
    docId,
    option
  );

  const finalOperations = useMemo(() => {
    if (additionalOperations) {
      return [...operations, ...additionalOperations];
    }
    return operations;
  }, [additionalOperations, operations]);

  const handleLinkTouchStart = useCallback(() => {
    preloadMobileDetailPage();
    docsService.preloadDoc(docId);
  }, [docId, docsService]);

  if (isInTrash || !docRecord) {
    return null;
  }

  return (
    <NavigationPanelTreeNode
      icon={Icon}
      name={docTitle}
      extractEmojiAsIcon={enableEmojiIcon}
      collapsed={collapsed}
      setCollapsed={setCollapsed}
      to={`/${docId}`}
      onLinkTouchStart={handleLinkTouchStart}
      active={active}
      postfix={
        referencesLoading &&
        !collapsed && (
          <div className={styles.loadingIcon}>
            <Loading />
          </div>
        )
      }
      operations={finalOperations}
      data-testid={`navigation-panel-doc-${docId}`}
    >
      <Guard docId={docId} permission="Doc_Read">
        {canRead =>
          canRead
            ? children?.map((child, index) => (
                <NavigationPanelDocNode
                  key={`${child.docId}-${index}`}
                  docId={child.docId}
                  isLinked
                  parentPath={path}
                />
              ))
            : null
        }
      </Guard>
      <Guard docId={docId} permission="Doc_Update">
        {canEdit =>
          canEdit ? (
            <AddItemPlaceholder
              label={t['com.affine.rootAppSidebar.explorer.doc-add-tooltip']()}
              onClick={handleAddLinkedPage}
            />
          ) : null
        }
      </Guard>
    </NavigationPanelTreeNode>
  );
});
