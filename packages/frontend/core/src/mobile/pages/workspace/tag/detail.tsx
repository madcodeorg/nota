import { PageNotFound } from '@nota/core/desktop/pages/404';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { TagService } from '@nota/core/modules/tag';
import { useLiveData, useService } from '@nota/infra';
import { useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';

import { TagDetail } from '../../../views/all-docs/tag';

export const Component = () => {
  const params = useParams();
  const tagId = params.tagId;

  const globalContext = useService(GlobalContextService).globalContext;

  const tagList = useService(TagService).tagList;
  const currentTag = useLiveData(
    useMemo(() => tagList.tagByTagId$(tagId), [tagId, tagList])
  );

  useEffect(() => {
    if (currentTag) {
      globalContext.tagId.set(currentTag.id);
      globalContext.isTag.set(true);

      return () => {
        globalContext.tagId.set(null);
        globalContext.isTag.set(false);
      };
    }
    return;
  }, [currentTag, globalContext]);

  if (!currentTag) {
    return <PageNotFound />;
  }

  return <TagDetail tag={currentTag} />;
};
