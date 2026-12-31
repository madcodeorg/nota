import { Button, notify } from '@nota/component';
import { GuardService } from '@nota/core/modules/permissions';
import {
  getAFFiNEWorkspaceSchema,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { useServiceOptional } from '@nota/infra';
import { useCallback, useEffect, useRef, useState } from 'react';

import { SettingGroup } from '../group';
import { RowLayout } from '../row.layout';

export const DataBackupSettingGroup = () => {
  const workspace = useServiceOptional(WorkspaceService)?.workspace;
  const guard = useServiceOptional(GuardService);
  const activeExport = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => () => activeExport.current?.abort(), [workspace]);

  const handleExportBackup = useCallback(async () => {
    if (!workspace || activeExport.current) return;
    const request = new AbortController();
    activeExport.current = request;
    setExporting(true);
    const opened: ReturnType<typeof workspace.docs.open>[] = [];
    try {
      const collection = workspace.docCollection;
      const activeMetas = collection.meta.docMetas.filter(meta => !meta.trash);
      if (!activeMetas.length) {
        throw new Error('No pages are available to export in this workspace.');
      }

      for (const { id, title } of activeMetas) {
        if (!(await guard?.can('Doc_Read', id))) {
          throw new Error(
            'You need read access to every page to export this workspace.'
          );
        }
        request.signal.throwIfAborted();
        try {
          opened.push(workspace.docs.open(id));
          await workspace.engine.doc.waitForDocLoaded(id, request.signal);
        } catch (cause) {
          throw new Error(
            `Could not load “${title || 'Untitled'}” for export.`,
            { cause }
          );
        }
      }

      const { ZipTransformer } =
        await import('@blocksuite/affine/widgets/linked-doc');
      const pages = opened.map(({ doc }) => {
        const meta = collection.meta.getDocMeta(doc.id);
        if (!meta || meta.trash || !doc.blockSuiteDoc.root) {
          throw new Error(
            `Page “${meta?.title || 'Untitled'}” is unavailable. Try exporting again.`
          );
        }
        return doc.blockSuiteDoc;
      });
      await ZipTransformer.exportDocs(
        collection,
        getAFFiNEWorkspaceSchema(),
        pages,
        request.signal
      );
      notify.success({
        title: `Exported ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`,
      });
    } catch (error) {
      if (
        request.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        return;
      notify.error({
        title: 'Workspace export failed',
        message:
          error instanceof Error ? error.message : 'Please try again later.',
      });
    } finally {
      opened.forEach(entry => entry.release());
      activeExport.current = null;
      setExporting(false);
    }
  }, [guard, workspace]);

  if (!workspace) {
    return null;
  }

  return (
    <SettingGroup>
      <RowLayout label="Workspace ZIP">
        <Button
          size="default"
          loading={exporting}
          disabled={exporting}
          data-testid="mobile-export-workspace-backup"
          onClick={() => {
            handleExportBackup().catch(() => undefined);
          }}
        >
          Export
        </Button>
      </RowLayout>
    </SettingGroup>
  );
};
