import { notify, useConfirmModal } from '@nota/component';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import type { Workspace } from '@nota/core/modules/workspace';
import { WorkspacesService } from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';
import { useCallback } from 'react';

import { useNavigateHelper } from '../use-navigate-helper';

interface ConfirmEnableCloudOptions {
  /**
   * Fired when the workspace is successfully enabled
   */
  onSuccess?: () => void;
  /**
   * Fired when workspace is successfully enabled or user cancels the operation
   */
  onFinished?: () => void;
  openPageId?: string;
  serverId?: string;
}

export const useEnableCloud = () => {
  const t = useI18n();
  const googleAuthService = useService(GoogleAuthService);
  const googleStatus = useLiveData(googleAuthService.session.status$);
  const { openConfirmModal, closeConfirmModal } = useConfirmModal();
  const workspacesService = useService(WorkspacesService);

  const { jumpToPage } = useNavigateHelper();

  const confirmEnableCloud = useCallback(
    (ws: Workspace, options?: ConfirmEnableCloudOptions) => {
      let closed = false;
      const finish = () => {
        if (closed) return;
        closed = true;
        options?.onFinished?.();
      };

      const backUpToDrive = async () => {
        try {
          const { session } = googleAuthService;
          const connected = () =>
            session.status$.value === 'connected' && !!session.userInfo$.value;
          if (!connected()) await googleAuthService.connect();
          if (closed) return;
          if (!connected()) {
            throw new Error(
              'Connect Google Drive before backing up this workspace.'
            );
          }

          const { id } = await workspacesService.transformLocalToCloud(
            ws,
            null,
            'google-drive'
          );
          if (closed) return;
          jumpToPage(id, options?.openPageId || 'all');
          closeConfirmModal();
          options?.onSuccess?.();
          finish();
        } catch (error) {
          if (
            closed ||
            (error instanceof DOMException && error.name === 'AbortError')
          )
            return;
          notify.error({
            title: 'Could not set up Google Drive backup',
            message: error instanceof Error ? error.message : undefined,
          });
        }
      };

      openConfirmModal(
        {
          title: 'Back up this workspace to Google Drive?',
          description:
            'Nota will copy this local workspace to your Google Drive and keep it synced there. The Drive account and workspace remain under your control.',
          cancelText: t['com.affine.enableAffineCloudModal.button.cancel'](),
          confirmText:
            googleStatus === 'connected'
              ? 'Back up to Google Drive'
              : 'Connect Google and continue',
          confirmButtonOptions: {
            variant: 'primary',
            ['data-testid' as string]: 'confirm-google-drive-backup-button',
          },
          onConfirm: backUpToDrive,
          onOpenChange: open => {
            if (!open) finish();
          },
        },
        {
          autoClose: false,
        }
      );
    },
    [
      closeConfirmModal,
      googleAuthService,
      googleStatus,
      jumpToPage,
      openConfirmModal,
      t,
      workspacesService,
    ]
  );

  return confirmEnableCloud;
};
