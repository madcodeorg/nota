import { useLiveData, useService } from '@nota/infra';
import { createElement, lazy, Suspense } from 'react';

import { PeekViewService } from '../services/peek-view';

export { useInsidePeekView } from './modal-container';

const LazyPeekViewManagerModal = lazy(() =>
  import('./peek-view-manager').then(m => ({
    default: m.PeekViewManagerModal,
  }))
);

export const PeekViewManagerModal = () => {
  const peekViewEntity = useService(PeekViewService).peekView;
  const activePeekView = useLiveData(peekViewEntity.active$);

  if (!activePeekView) {
    return null;
  }

  return createElement(
    Suspense,
    null,
    createElement(LazyPeekViewManagerModal)
  );
};
