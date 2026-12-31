import { HomeRecent, useRecentNotes } from '@nota/core/components/home-recent';
import { DocsService } from '@nota/core/modules/doc';
import { useService } from '@nota/infra';
import { useEffect } from 'react';

import {
  preloadMobileDetailPage,
  useDocTouchStart,
} from '../../utils/preload-doc';

export const RecentDocs = ({ max = 4 }: { max?: number }) => {
  const docsService = useService(DocsService);
  const cardMetas = useRecentNotes(max);
  const onTouchStart = useDocTouchStart();
  const first = cardMetas[0]?.id;
  const second = cardMetas[1]?.id;
  useEffect(() => {
    if (!first) return;
    const warm = () => {
      if (document.visibilityState !== 'visible') return;
      // Native chunks are local. Wait for touch intent on the web before
      // downloading the editor.
      if (BUILD_CONFIG.isNative) preloadMobileDetailPage();
      docsService.preloadDoc(first);
      if (second) docsService.preloadDoc(second);
    };
    if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(warm);
      return () => cancelIdleCallback(handle);
    }
    const timer = setTimeout(warm, 500);
    return () => clearTimeout(timer);
  }, [docsService, first, second]);

  return <HomeRecent notes={cardMetas} mobile onTouchStart={onTouchStart} />;
};
