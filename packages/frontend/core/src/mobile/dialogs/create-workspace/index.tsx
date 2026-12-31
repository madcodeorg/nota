import { Button, ConfirmModal, notify, RowInput } from '@nota/component';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import type {
  DialogComponentProps,
  GLOBAL_DIALOG_SCHEMA,
} from '@nota/core/modules/dialogs';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import { WorkspacesService } from '@nota/core/modules/workspace';
import { buildShowcaseWorkspace } from '@nota/core/utils/first-app-data';
import { DEFAULT_WORKSPACE_NAME } from '@nota/env/constant';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';
import track from '@nota/track';
import { useCallback, useState } from 'react';

type TargetFlavour = 'local' | 'google-drive';

export const CreateWorkspaceDialog = ({
  serverId,
  close,
}: DialogComponentProps<GLOBAL_DIALOG_SCHEMA['create-workspace']>) => {
  const t = useI18n();
  const googleAuthService = useService(GoogleAuthService);
  const workspacesService = useService(WorkspacesService);
  const { jumpToPage } = useNavigateHelper();
  const googleStatus = useLiveData(googleAuthService.session.status$);
  const googleUser = useLiveData(googleAuthService.session.userInfo$);

  const [workspaceName, setWorkspaceName] = useState('');
  const [targetFlavour, setTargetFlavour] = useState<TargetFlavour>(
    serverId === 'google-drive' ? 'google-drive' : 'local'
  );
  const [loading, setLoading] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const handleConnectGoogle = useAsyncCallback(async () => {
    setConnectingGoogle(true);
    try {
      await googleAuthService.connect();
      workspacesService.list.revalidate();
    } catch (error) {
      notify.error({
        title: 'Could not connect Google Drive',
        message:
          error instanceof Error ? error.message : 'Please try again later.',
      });
    } finally {
      setConnectingGoogle(false);
    }
  }, [googleAuthService, workspacesService.list]);

  const handleCreate = useAsyncCallback(async () => {
    if (loading) return;
    setLoading(true);
    try {
      const name = workspaceName.trim() || DEFAULT_WORKSPACE_NAME;
      track.$.$.$.createWorkspace({ flavour: targetFlavour });
      const res = await buildShowcaseWorkspace(
        workspacesService,
        targetFlavour,
        name
      );
      close({ metadata: res.meta, defaultDocId: res.defaultDocId });
      jumpToPage(res.meta.id, 'home');
    } catch (error) {
      notify.error({
        title: 'Failed to create workspace',
        message:
          error instanceof Error ? error.message : 'Please try again later.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    close,
    jumpToPage,
    loading,
    targetFlavour,
    workspaceName,
    workspacesService,
  ]);

  const onOpenChange = useCallback(
    (open: boolean) => {
      if (!open) close();
    },
    [close]
  );

  const needsGoogleConnection =
    targetFlavour === 'google-drive' && googleStatus !== 'connected';

  return (
    <ConfirmModal
      open
      onOpenChange={onOpenChange}
      title={t['com.affine.nameWorkspace.title']()}
      description="Choose a name and storage option for your workspace."
      cancelText={t['com.affine.nameWorkspace.button.cancel']()}
      customConfirmButton={() => (
        <Button
          variant="primary"
          disabled={needsGoogleConnection}
          loading={loading}
          data-testid="mobile-create-workspace-submit"
          onClick={handleCreate}
        >
          {t['com.affine.nameWorkspace.button.create']()}
        </Button>
      )}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          paddingTop: 6,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--affine-text-secondary-color)',
            }}
          >
            {t['com.affine.nameWorkspace.subtitle.workspace-name']()}
          </label>
          <RowInput
            autoFocus
            value={workspaceName}
            onChange={setWorkspaceName}
            placeholder={t['com.affine.nameWorkspace.placeholder']()}
            maxLength={64}
            data-testid="mobile-create-workspace-name"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--affine-text-secondary-color)',
            }}
          >
            Storage
          </label>

          <button
            type="button"
            onClick={() => setTargetFlavour('local')}
            data-testid="mobile-workspace-type-local"
            style={{
              textAlign: 'left',
              padding: '10px 12px',
              borderRadius: 10,
              border:
                targetFlavour === 'local'
                  ? '1.5px solid var(--nota-accent)'
                  : '1px solid var(--affine-border-color)',
              background: 'var(--affine-background-secondary-color)',
              color: 'var(--affine-text-primary-color)',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Local on this device
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--affine-text-secondary-color)',
                marginTop: 2,
              }}
            >
              Stored privately in local SQLite/IndexedDB. No account needed.
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTargetFlavour('google-drive')}
            data-testid="mobile-workspace-type-drive"
            style={{
              textAlign: 'left',
              padding: '10px 12px',
              borderRadius: 10,
              border:
                targetFlavour === 'google-drive'
                  ? '1.5px solid var(--nota-accent)'
                  : '1px solid var(--affine-border-color)',
              background: 'var(--affine-background-secondary-color)',
              color: 'var(--affine-text-primary-color)',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Google Drive sync
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--affine-text-secondary-color)',
                marginTop: 2,
              }}
            >
              {googleUser?.email
                ? `Synced with ${googleUser.email} and cached locally.`
                : 'Sync across Desktop, iPad, iPhone, and Android via your Drive.'}
            </div>
          </button>

          {needsGoogleConnection ? (
            <Button
              variant="secondary"
              loading={connectingGoogle}
              onClick={handleConnectGoogle}
              data-testid="mobile-create-workspace-connect-drive"
            >
              Connect Google Drive
            </Button>
          ) : null}
        </div>
      </div>
    </ConfirmModal>
  );
};
