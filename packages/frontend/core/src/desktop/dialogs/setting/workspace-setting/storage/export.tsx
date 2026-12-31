import { ExportIcon } from '@blocksuite/icons/rc';
import { notify } from '@nota/component';
import { SettingRow } from '@nota/component/setting-components';
import { Button } from '@nota/component/ui/button';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { flushWorkspaceForBackup } from '@nota/core/desktop/pages/workspace/local-backup-side-effect';
import { DesktopApiService } from '@nota/core/modules/desktop-api';
import type { Workspace } from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import { useService } from '@nota/infra';
import { universalId } from '@nota/nbstore';
import track from '@nota/track';
import { useEffect, useState } from 'react';

import { LocalBackupPanel } from './local-backup';

interface ExportPanelProps {
  workspace: Workspace;
}

export const DesktopExportPanel = ({ workspace }: ExportPanelProps) => {
  const t = useI18n();
  const desktopApi = useService(DesktopApiService);
  const isLocalWorkspace = workspace.flavour === 'local';

  const [saving, setSaving] = useState<'full' | 'quick' | null>(null);
  const [preparing, setPreparing] = useState<AbortController | null>(null);
  useEffect(() => () => preparing?.abort(), [preparing, workspace]);

  const onExport = useAsyncCallback(
    async (mode: 'full' | 'quick') => {
      if (saving) return;
      setSaving(mode);
      try {
        if (mode === 'full' && !isLocalWorkspace) {
          const controller = new AbortController();
          const { signal } = controller;
          setPreparing(controller);
          try {
            await workspace.engine.doc.waitForSynced(undefined, signal);
            signal.throwIfAborted();
            await workspace.engine.blob.fullDownload(undefined, signal);
            signal.throwIfAborted();
          } catch (error) {
            if (signal.aborted) return;
            throw error;
          } finally {
            setPreparing(null);
          }
        }
        if (!desktopApi.handler)
          throw new Error('Backup is unavailable. Try again.');
        track.$.settingsPanel.workspace.export({
          type: 'workspace',
        });

        await flushWorkspaceForBackup(workspace);

        const result = await desktopApi.handler.dialog.saveDBFileAs(
          universalId({
            peer: workspace.flavour,
            type: 'workspace',
            id: workspace.id,
          }),
          workspace.name$.getValue() ?? 'db'
        );
        if (result?.error) {
          throw new Error(result.error);
        } else if (!result?.canceled) {
          notify.success({ title: t['Export success']() });
        }
      } catch (e: any) {
        notify.error({ title: t['Export failed'](), message: e.message });
      } finally {
        setSaving(null);
      }
    },
    [desktopApi, isLocalWorkspace, saving, t, workspace]
  );

  return (
    <>
      {isLocalWorkspace ? <LocalBackupPanel workspace={workspace} /> : null}
      <SettingRow
        name={t['Full Backup']()}
        desc={isLocalWorkspace ? undefined : t['Full Backup Hint']()}
      >
        {preparing ? (
          <Button onClick={() => preparing.abort()}>{t['Cancel']()}</Button>
        ) : (
          <Button
            variant="primary"
            data-testid={
              isLocalWorkspace
                ? 'export-affine-backup'
                : 'export-affine-full-sync'
            }
            onClick={() => onExport('full')}
            loading={saving === 'full'}
            disabled={saving !== null}
            prefix={isLocalWorkspace ? undefined : <ExportIcon />}
          >
            {t['Full Backup']()}
          </Button>
        )}
      </SettingRow>
      {!isLocalWorkspace ? (
        <SettingRow
          name={t['Quick Export']()}
          desc={t['Quick Export Description']()}
        >
          <Button
            data-testid="export-affine-backup"
            onClick={() => onExport('quick')}
            disabled={saving !== null}
          >
            {t['Quick Export']()}
          </Button>
        </SettingRow>
      ) : null}
    </>
  );
};
