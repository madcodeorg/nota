import { IconButton } from '@nota/component';
import { IsFavoriteIcon } from '@nota/core/components/pure/icons';
import { CompatibleFavoriteItemsAdapter } from '@nota/core/modules/favorite';
import type { Tag } from '@nota/core/modules/tag';
import { WorkbenchLink } from '@nota/core/modules/workbench';
import { useLiveData, useService } from '@nota/infra';
import { memo, type MouseEvent, useCallback, useMemo } from 'react';

import { content, item, prefixIcon, suffixIcon } from './styles.css';

export const TagItem = memo(function TagItem({ tag }: { tag: Tag }) {
  const favAdapter = useService(CompatibleFavoriteItemsAdapter);
  const isFavorite = useLiveData(
    useMemo(() => favAdapter.isFavorite$(tag.id, 'tag'), [favAdapter, tag.id])
  );
  const color = useLiveData(tag.color$);
  const name = useLiveData(tag.value$);

  const toggle = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      favAdapter.toggle(tag.id, 'tag');
    },
    [favAdapter, tag.id]
  );

  return (
    <WorkbenchLink to={`/tag/${tag.id}`} className={item}>
      <div className={prefixIcon} style={{ color }} />
      <span className={content}>{name}</span>
      <IconButton
        className={suffixIcon}
        onClick={toggle}
        icon={<IsFavoriteIcon favorite={isFavorite} />}
        size="24"
      />
    </WorkbenchLink>
  );
});
