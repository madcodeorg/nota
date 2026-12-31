import {
  DeleteIcon,
  DeletePermanentlyIcon,
  ResetIcon,
} from '@blocksuite/icons/rc';
import { Button, IconButton, toast, useConfirmModal } from '@nota/component';
import { useBlockSuiteMetaHelper } from '@nota/core/components/hooks/nota/use-block-suite-meta-helper';
import { CollectionRulesService } from '@nota/core/modules/collection-rules';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { useI18n } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';

import { Page, PageHeader } from '../../components';
import { useTabletShell } from '../../hooks/use-tablet-layout';
import * as styles from './trash.css';

const TrashDocRow = memo(function TrashDocRow({
  docId,
  onRestore,
  onDelete,
}: {
  docId: string;
  onRestore: (id: string) => void;
  onDelete: (id: string, title: string) => void;
}) {
  const docDisplayMetaService = useService(DocDisplayMetaService);
  const title = useLiveData(
    useMemo(
      () => docDisplayMetaService.title$(docId),
      [docDisplayMetaService, docId]
    )
  );
  const DocIcon = useLiveData(
    useMemo(
      () => docDisplayMetaService.icon$(docId),
      [docDisplayMetaService, docId]
    )
  );

  return (
    <div className={styles.row} data-testid={`mobile-trash-row-${docId}`}>
      <div className={styles.rowMain}>
        <DocIcon />
        <span className={styles.rowTitle}>{title}</span>
      </div>
      <div className={styles.rowActions}>
        <Button
          size="default"
          prefix={<ResetIcon />}
          onClick={() => onRestore(docId)}
          data-testid={`mobile-trash-restore-${docId}`}
        >
          Restore
        </Button>
        <IconButton
          size={24}
          icon={<DeletePermanentlyIcon />}
          aria-label={`Delete ${title} permanently`}
          data-testid={`mobile-trash-delete-${docId}`}
          onClick={() => onDelete(docId, title)}
        />
      </div>
    </div>
  );
});

export const Component = () => {
  const t = useI18n();
  const { isTablet } = useTabletShell();
  const collectionRulesService = useService(CollectionRulesService);
  const { restoreFromTrash, permanentlyDeletePage } = useBlockSuiteMetaHelper();
  const { openConfirmModal } = useConfirmModal();
  const [trashedDocIds, setTrashedDocIds] = useState<string[]>([]);

  useEffect(() => {
    const subscription = collectionRulesService
      .watch({
        filters: [
          {
            type: 'system',
            key: 'trash',
            method: 'is',
            value: 'true',
          },
        ],
        orderBy: {
          type: 'system',
          key: 'updatedAt',
          desc: true,
        },
      })
      .subscribe({
        next: result => {
          const ids = Array.from(
            new Set(result.groups.flatMap(group => group.items))
          );
          setTrashedDocIds(ids);
        },
        error: console.error,
      });

    return () => subscription.unsubscribe();
  }, [collectionRulesService]);

  const handleRestore = useCallback(
    (docId: string) => {
      restoreFromTrash(docId);
      toast(
        t['com.affine.toastMessage.restored']({
          title: 'doc',
        })
      );
    },
    [restoreFromTrash, t]
  );

  const handleDelete = useCallback(
    (docId: string, title: string) => {
      openConfirmModal({
        title: `${t['com.affine.trashOperation.deletePermanently']()}?`,
        description: `${t['com.affine.trashOperation.deleteDescription']()} (${title})`,
        cancelText: t['Cancel'](),
        confirmText: t['com.affine.trashOperation.delete'](),
        confirmButtonOptions: { variant: 'error' },
        onConfirm: () => {
          permanentlyDeletePage(docId);
          toast(t['com.affine.toastMessage.permanentlyDeleted']());
        },
      });
    },
    [openConfirmModal, permanentlyDeletePage, t]
  );

  const header = useMemo(
    () => (
      <PageHeader back={!isTablet}>
        <span>{t['Trash']()}</span>
      </PageHeader>
    ),
    [isTablet, t]
  );

  return (
    <Page header={header} tab>
      <div className={styles.container} data-testid="mobile-trash-page">
        {trashedDocIds.length === 0 ? (
          <div className={styles.emptyState}>
            <DeleteIcon fontSize={32} />
            <div className={styles.emptyTitle}>{t['Trash']()} is empty</div>
            <span>
              Deleted pages stay here until you restore or erase them.
            </span>
          </div>
        ) : (
          trashedDocIds.map(docId => (
            <TrashDocRow
              key={docId}
              docId={docId}
              onRestore={handleRestore}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>
    </Page>
  );
};
