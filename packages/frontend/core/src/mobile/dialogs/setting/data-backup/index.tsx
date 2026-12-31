import { Button, notify } from '@nota/component';
import {
  getAFFiNEWorkspaceSchema,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { useServiceOptional } from '@nota/infra';
import { useCallback, useState } from 'react';

import { SettingGroup } from '../group';
import { RowLayout } from '../row.layout';

export const DataBackupSettingGroup = () => {
  const workspace = useServiceOptional(WorkspaceService)?.workspace;
  const [exporting, setExporting] = useState(false);

  const handleExportBackup = useCallback(async () => {
    if (!workspace || exporting) return;
    setExporting(true);
    try {
      const collection = workspace.docCollection;
      const activeMetas = collection.meta.docMetas.filter(meta => !meta.trash);

      for (const meta of activeMetas) {
        const doc = collection.getDoc(meta.id);
        if (!doc) continue;
        if (!doc.getStore().root) {
          try {
            doc.load();
          } catch {
            // Skip individual unloaded docs that cannot hydrate cleanly.
          }
        }
      }

      const pages = activeMetas
        .map(meta => collection.getDoc(meta.id)?.getStore())
        .filter((store): store is NonNullable<typeof store> =>
          Boolean(store?.root)
        );

      if (pages.length === 0) {
        throw new Error('No pages are available to export in this workspace.');
      }

      const { ZipTransformer } =
        await import('@blocksuite/affine/widgets/linked-doc');

      await ZipTransformer.exportDocs(
        collection,
        getAFFiNEWorkspaceSchema(),
        pages
      );
      notify.success({
        title: `Exported ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      notify.error({
        title: 'Workspace export failed',
        message:
          error instanceof Error ? error.message : 'Please try again later.',
      });
    } finally {
      setExporting(false);
    }
  }, [exporting, workspace]);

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
