import { DocsService } from '@nota/core/modules/doc';
import type { Editor } from '@nota/core/modules/editor';
import { EditorsService } from '@nota/core/modules/editor';
import { ViewService } from '@nota/core/modules/workbench/services/view';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { FrameworkScope, useLiveData, useService } from '@nota/infra';
import {
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const useLoadDoc = (pageId: string, active: boolean, canAccess?: boolean) => {
  const currentWorkspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const docRecordList = docsService.list;
  const docListReady = useLiveData(docRecordList.isReady$);
  const docRecord = useLiveData(
    useMemo(() => docRecordList.doc$(pageId), [docRecordList, pageId])
  );
  const viewService = useService(ViewService);

  const [opened, setOpened] = useState<Editor | null>(null);
  const editorRef = useRef<Editor | null>(null);
  // A route or access change can render before the previous layout cleanup.
  const editor =
    canAccess && docRecord && opened?.doc.record === docRecord ? opened : null;
  const doc = editor?.doc;
  const missing = canAccess === false || (docListReady && !docRecord);
  // Retain opened notes, but don't start a load after the user has left.
  const recordToOpen = canAccess && (active || editor) ? docRecord : undefined;

  useLayoutEffect(() => {
    if (!recordToOpen) {
      setOpened(null);
      return;
    }
    const { doc, release } = docsService.open(pageId);
    try {
      const editor = doc.scope.get(EditorsService).createEditor();
      editorRef.current = editor;
      setOpened(editor);
      return () => {
        editorRef.current = null;
        try {
          editor.dispose();
        } finally {
          release();
        }
      };
    } catch (error) {
      release();
      throw error;
    }
  }, [docsService, pageId, recordToOpen]);

  // Read the newly opened editor in the same layout pass, so a canvas link
  // applies its mode before the first editor host mounts.
  useLayoutEffect(() => {
    if (!active || !recordToOpen) {
      return;
    }
    return editorRef.current?.bindWorkbenchView(viewService.view);
  }, [active, recordToOpen, viewService.view]);

  // set sync engine priority target only while active
  useLayoutEffect(() => {
    if (!active || !editor) {
      return;
    }
    return currentWorkspace.engine.doc.addPriority(pageId, 10);
  }, [active, currentWorkspace, editor, pageId]);

  const isInTrash = useLiveData(
    useMemo(() => doc?.meta$.map(meta => meta.trash), [doc])
  );

  useEffect(() => {
    if (doc && isInTrash) {
      doc.blockSuiteDoc.readonly = true;
    }
  }, [doc, isInTrash]);

  return {
    doc,
    editor,
    missing,
  };
};

/**
 * A common wrapper for detail page for both mobile and desktop page.
 * It only contains the logic for page loading, context setup, but not the page content.
 */
export const DetailPageWrapper = ({
  pageId,
  children,
  skeleton,
  notFound,
  canAccess,
  active = true,
  onDocMissing,
}: PropsWithChildren<{
  pageId: string;
  skeleton: ReactNode;
  notFound: ReactNode;
  canAccess?: boolean;
  active?: boolean;
  onDocMissing?: () => void;
}>) => {
  const { doc, editor, missing } = useLoadDoc(pageId, active, canAccess);

  useEffect(() => {
    if (missing) {
      onDocMissing?.();
    }
  }, [missing, onDocMissing]);

  // Check docRecord (available synchronously) instead of doc (set in useLayoutEffect)
  // so navigating from /all or /chat doesn't flash <PageNotFound /> on frame 1.
  if (missing) {
    return active ? notFound : null;
  }

  if (!doc || !editor) {
    return active ? skeleton : null;
  }

  return (
    <FrameworkScope scope={doc.scope}>
      <FrameworkScope scope={editor.scope}>{children}</FrameworkScope>
    </FrameworkScope>
  );
};
