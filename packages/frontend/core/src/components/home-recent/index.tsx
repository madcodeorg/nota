import type { DocMeta } from '@blocksuite/affine/store';
import { useBlockSuiteDocMeta } from '@nota/core/components/hooks/use-block-suite-page-meta';
import { DocsService } from '@nota/core/modules/doc';
import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { CompatibleFavoriteItemsAdapter } from '@nota/core/modules/favorite';
import { WorkbenchLink, WorkbenchService } from '@nota/core/modules/workbench';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { isArtwork } from '@nota/core/utils/met-artwork';
import {
  clampCoverPositionY,
  isPageCoverCustom,
} from '@nota/core/utils/page-cover';
import { LiveData, useLiveData, useService } from '@nota/infra';
import { CaretRightIcon, FileTextIcon, StarIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import {
  memo,
  type TouchEventHandler,
  useEffect,
  useMemo,
  useState,
} from 'react';

import hills from './hills.jpg';
import * as styles from './styles.css';
import field from './wheat.jpg';

export function useRecentNotes(max = 4) {
  const workspace = useService(WorkspaceService).workspace;
  const metas = useBlockSuiteDocMeta(workspace.docCollection);
  return useMemo(() => {
    const recent: DocMeta[] = [];
    for (const meta of metas) {
      if (meta.trash) continue;
      const time = meta.updatedDate ?? meta.createDate;
      const index = recent.findIndex(
        item => (item.updatedDate ?? item.createDate) < time
      );
      if (index >= 0) recent.splice(index, 0, meta);
      else if (recent.length < max) recent.push(meta);
      if (recent.length > max) recent.pop();
    }
    return recent;
  }, [max, metas]);
}

function useUploadedCover(blobId?: string) {
  const { blobSync } = useService(WorkspaceService).workspace.docCollection;
  const [cover, setCover] = useState<{ id: string; url: string }>();
  useEffect(() => {
    if (!blobId) return;
    let disposed = false;
    let url: string | undefined;
    blobSync
      .get(blobId)
      .then(blob => {
        if (!blob || disposed) return;
        url = URL.createObjectURL(blob);
        setCover({ id: blobId, url });
      })
      .catch(() => {
        // A synced cover may still be unavailable on this device.
      });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobId, blobSync]);
  return cover && cover.id === blobId ? cover.url : undefined;
}

export const HomeThumbnail = memo(function HomeThumbnail({
  docId,
  className,
}: {
  docId: string;
  className?: string;
}) {
  const docs = useService(DocsService);
  const record = useLiveData(docs.list.doc$(docId));
  const properties = useLiveData(record?.properties$);
  const cover = isPageCoverCustom(properties?.coverCustom)
    ? properties.coverCustom
    : null;
  const uploaded = useUploadedCover(
    !properties?.coverHidden && cover?.kind === 'blob'
      ? cover.blobId
      : undefined
  );
  const [failed, setFailed] = useState<string>();
  const artwork = properties?.coverArtwork;
  const position = clampCoverPositionY(properties?.coverPositionY);
  const fallback = docId.charCodeAt(1) % 2 ? hills : field;
  let src = isArtwork(artwork) ? artwork.imageUrl : undefined;
  if (cover?.kind === 'blob') src = uploaded;
  if (cover?.kind === 'url') src = cover.url;

  return (
    <span className={clsx(styles.thumbnail, className)} aria-hidden="true">
      {properties?.coverHidden ? (
        <FileTextIcon size="62%" />
      ) : cover?.kind === 'gradient' ? (
        <span className={styles.picture} style={{ background: cover.value }} />
      ) : (
        <>
          <img src={fallback} className={styles.picture} alt="" />
          {src && src !== failed ? (
            <img
              src={src}
              alt=""
              className={styles.picture}
              decoding="async"
              referrerPolicy="no-referrer"
              style={{ objectPosition: `center ${position}%` }}
              onError={() => setFailed(src)}
            />
          ) : null}
        </>
      )}
    </span>
  );
});

function Preview({ docId }: { docId: string }) {
  const indexer = useService(WorkspaceService).workspace.engine.indexer;
  // Existing summary indexes join adjacent paragraphs without a separator.
  // Read a short excerpt from one block, without opening the editor.
  const result = useLiveData(
    useMemo(
      () =>
        LiveData.from(
          indexer.search$(
            'block',
            { type: 'match', field: 'docId', match: docId },
            {
              fields: ['content', 'flavour'],
              pagination: { limit: 8 },
            }
          ),
          null
        ),
      [docId, indexer]
    )
  );
  const paragraphs: string[] = [];
  for (const { fields } of result?.nodes ?? []) {
    const flavour =
      typeof fields.flavour === 'string' ? fields.flavour : fields.flavour?.[0];
    if (
      flavour !== 'affine:paragraph' &&
      flavour !== 'affine:list' &&
      flavour !== 'affine:code'
    )
      continue;
    const text =
      typeof fields.content === 'string' ? fields.content : fields.content?.[0];
    if (text?.trim()) paragraphs.push(text.trim());
  }
  const preview = paragraphs.find(text => text.length >= 28) ?? paragraphs[0];
  return preview ? <span className={styles.preview}>{preview}</span> : null;
}

function RecentRow({ docId }: { docId: string }) {
  const favorites = useService(CompatibleFavoriteItemsAdapter);
  const display = useService(DocDisplayMetaService);
  const title = useLiveData(
    useMemo(() => display.title$(docId), [display, docId])
  );
  const favorite = useLiveData(
    useMemo(() => favorites.isFavorite$(docId, 'doc'), [docId, favorites])
  );
  return (
    <li className={styles.row}>
      <WorkbenchLink
        className={styles.link}
        to={`/${docId}`}
        data-doc-id={docId}
        data-testid="doc-card"
      >
        <HomeThumbnail docId={docId} />
        <span className={styles.copy}>
          <span className={styles.title}>{title || 'Untitled'}</span>
          <Preview docId={docId} />
        </span>
      </WorkbenchLink>
      <button
        type="button"
        aria-label={`Favorite ${title || 'Untitled'}`}
        aria-pressed={!!favorite}
        onClick={() => favorites.toggle(docId, 'doc')}
        className={styles.favorite}
      >
        <StarIcon
          size={21}
          weight={favorite ? 'fill' : 'regular'}
          aria-hidden
        />
      </button>
    </li>
  );
}

export function HomeRecent({
  notes,
  mobile = false,
  onTouchStart,
}: {
  notes: DocMeta[];
  mobile?: boolean;
  onTouchStart?: TouchEventHandler<HTMLUListElement>;
}) {
  const workbench = useService(WorkbenchService).workbench;
  if (!notes.length) return null;
  return (
    <section
      className={styles.recent}
      data-mobile={mobile}
      data-testid="recent-docs"
    >
      <div className={styles.header}>
        <h2 className={styles.heading}>Recent</h2>
        <button
          type="button"
          className={styles.all}
          onClick={() => workbench.open('/all')}
        >
          All notes <CaretRightIcon size={15} aria-hidden />
        </button>
      </div>
      <ul
        className={styles.list}
        data-testid="recent-docs-list"
        onTouchStart={onTouchStart}
      >
        {notes.map(note => (
          <RecentRow key={note.id} docId={note.id} />
        ))}
      </ul>
    </section>
  );
}
