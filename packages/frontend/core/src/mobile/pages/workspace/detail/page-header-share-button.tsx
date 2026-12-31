import { ShareiOsIcon } from '@blocksuite/icons/rc';
import { IconButton, MobileMenu } from '@nota/component';
import { useEnableCloud } from '@nota/core/components/hooks/nota/use-enable-cloud';
import { DocService } from '@nota/core/modules/doc';
import {
  isServerBackedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import { useServices } from '@nota/infra';
import { lazy, Suspense, useState } from 'react';

import * as styles from './page-header-share-button.css';

const ShareMenuContent = lazy(() =>
  import('@nota/core/modules/share-menu').then(m => ({
    default: m.ShareMenuContent,
  }))
);

export const PageHeaderShareButton = () => {
  const t = useI18n();
  const { workspaceService, docService } = useServices({
    WorkspaceService,
    DocService,
  });
  const workspace = workspaceService.workspace;
  const doc = docService.doc.blockSuiteDoc;
  const confirmEnableCloud = useEnableCloud();
  const [open, setOpen] = useState(false);

  if (!isServerBackedWorkspaceFlavour(workspace.meta.flavour)) {
    return null;
  }

  return (
    <MobileMenu
      rootOptions={{ open, onOpenChange: setOpen }}
      items={
        open ? (
          <div className={styles.content}>
            <Suspense fallback={null}>
              <ShareMenuContent
                workspaceMetadata={workspace.meta}
                currentPage={doc}
                onEnableAffineCloud={() =>
                  confirmEnableCloud(workspace, {
                    openPageId: doc.id,
                  })
                }
              />
            </Suspense>
          </div>
        ) : null
      }
    >
      <IconButton
        aria-label={t['com.affine.share-menu.shareButton']()}
        size={24}
        style={{ padding: 10 }}
        icon={<ShareiOsIcon />}
      />
    </MobileMenu>
  );
};
