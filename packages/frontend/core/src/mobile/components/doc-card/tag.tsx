import { MoreHorizontalIcon } from '@blocksuite/icons/rc';
import type { Tag } from '@nota/core/modules/tag';
import { TagService } from '@nota/core/modules/tag';
import { useLiveData, useService } from '@nota/infra';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import { memo, useMemo } from 'react';

import * as styles from './tag.css';

const DocCardTag = memo(function DocCardTag({ tag }: { tag: Tag }) {
  const name = useLiveData(tag.value$);
  const color = useLiveData(tag.color$);

  return (
    <li
      data-name={name}
      data-color={color}
      className={styles.tag}
      style={assignInlineVars({ [styles.tagColorVar]: color })}
    >
      {name}
    </li>
  );
});

const DocCardTagsRenderer = memo(function DocCardTagsRenderer({
  tags,
}: {
  tags: Tag[];
}) {
  return (
    <ul className={styles.tags}>
      {tags.slice(0, 2).map(tag => (
        <DocCardTag key={tag.id} tag={tag} />
      ))}
      {tags.length > 2 ? <MoreHorizontalIcon className={styles.more} /> : null}
    </ul>
  );
});

export const DocCardTags = memo(function DocCardTags({
  docId,
}: {
  docId: string;
  rows?: number;
}) {
  const tagService = useService(TagService);
  const tags = useLiveData(
    useMemo(
      () => tagService.tagList.tagsByPageId$(docId),
      [docId, tagService.tagList]
    )
  );

  if (!tags.length) return null;
  return <DocCardTagsRenderer tags={tags} />;
});
