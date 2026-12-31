import type { DocMeta } from '@blocksuite/affine/store';
import { IconButton, Skeleton } from '@nota/component';
import { useCatchEventCallback } from '@nota/core/components/hooks/use-catch-event-hook';
import { PagePreview } from '@nota/core/components/page-list/page-content-preview';
import { IsFavoriteIcon } from '@nota/core/components/pure/icons';
import { DocsService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { CompatibleFavoriteItemsAdapter } from '@nota/core/modules/favorite';
import {
  WorkbenchLink,
  type WorkbenchLinkProps,
} from '@nota/core/modules/workbench';
import { useLiveData, useService } from '@nota/infra';
import clsx from 'clsx';
import {
  forwardRef,
  memo,
  type ReactNode,
  type TouchEvent,
  useCallback,
  useMemo,
} from 'react';

import { preloadMobileDetailPage } from '../../utils/preload-doc';
import * as styles from './styles.css';
import { DocCardTags } from './tag';

export const calcRowsById = (id: string, min = 2, max = 8) => {
  const code = id.charCodeAt(0);
  return Math.floor((code % (max - min)) + min);
};

export interface DocCardProps extends Omit<WorkbenchLinkProps, 'to'> {
  meta: {
    id: DocMeta['id'];
    title?: ReactNode;
  } & { [key: string]: any };
  showTags?: boolean;

  /**
   * When enabled, preview's height will be calculated based on `meta.id`
   */
  autoHeightById?: boolean;
}

export const DocCard = memo(
  forwardRef<HTMLAnchorElement, DocCardProps>(function DocCard(
    {
      showTags = true,
      meta,
      className,
      autoHeightById,
      onTouchStart,
      ...attrs
    },
    outerRef
  ) {
    const docsService = useService(DocsService);
    const favAdapter = useService(CompatibleFavoriteItemsAdapter);
    const docDisplayService = useService(DocDisplayMetaService);
    const title = useLiveData(
      useMemo(
        () => docDisplayService.title$(meta.id),
        [docDisplayService, meta.id]
      )
    );
    const favorited = useLiveData(
      useMemo(
        () => favAdapter.isFavorite$(meta.id, 'doc'),
        [favAdapter, meta.id]
      )
    );

    const toggleFavorite = useCatchEventCallback(
      (e: React.MouseEvent) => {
        e.preventDefault();
        favAdapter.toggle(meta.id, 'doc');
      },
      [favAdapter, meta.id]
    );

    const handleTouchStart = useCallback(
      (e: TouchEvent<HTMLAnchorElement>) => {
        preloadMobileDetailPage();
        docsService.preloadDoc(meta.id);
        onTouchStart?.(e);
      },
      [docsService, meta.id, onTouchStart]
    );

    const contentStyle = useMemo(() => {
      if (!autoHeightById) return { flex: 1 };
      const rows = calcRowsById(meta.id);
      return { height: `${rows * 18}px` };
    }, [autoHeightById, meta.id]);

    return (
      <WorkbenchLink
        to={`/${meta.id}`}
        ref={outerRef}
        className={clsx(styles.card, className)}
        data-testid="doc-card"
        data-doc-id={meta.id}
        onTouchStart={handleTouchStart}
        {...attrs}
      >
        <header className={styles.head} data-testid="doc-card-header">
          <h3 className={styles.title}>{title}</h3>
          <IconButton
            aria-label="favorite"
            icon={
              <IsFavoriteIcon onClick={toggleFavorite} favorite={favorited} />
            }
          />
        </header>
        <main className={styles.content} style={contentStyle}>
          <PagePreview
            fallback={
              <>
                <Skeleton />
                <Skeleton width={'60%'} />
              </>
            }
            pageId={meta.id}
            emptyFallback={<div className={styles.contentEmpty}>Empty</div>}
          />
        </main>
        {showTags ? <DocCardTags docId={meta.id} rows={2} /> : null}
      </WorkbenchLink>
    );
  })
);
