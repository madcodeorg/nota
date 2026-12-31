import { DocsService } from '@nota/core/modules/doc';
import { useService } from '@nota/infra';
import { type TouchEvent, useCallback } from 'react';

export const loadMobileDetailPage = () =>
  import('../pages/workspace/detail/mobile-detail-page');

export function preloadMobileDetailPage() {
  // The route loader will retry if the speculative chunk fetch fails.
  void loadMobileDetailPage().catch(() => {});
}

export function useDocTouchStart() {
  const docsService = useService(DocsService);
  return useCallback(
    (event: TouchEvent) => {
      if (!(event.target instanceof Element) || event.touches.length !== 1)
        return;
      const docId =
        event.target.closest<HTMLElement>('[data-doc-id]')?.dataset.docId;
      if (!docId) return;
      preloadMobileDetailPage();
      docsService.preloadDoc(docId);
    },
    [docsService]
  );
}
