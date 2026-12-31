import { ViewBody } from '@nota/core/modules/workbench/view/view-islands';
import { useState } from 'react';
import { Outlet, useMatches } from 'react-router-dom';

import type { handle as detailHandle } from './detail-page';

export const NotesLayout = () => {
  const route = useMatches().at(-1);
  // The note route loads its editor before navigation commits. Keep the same
  // pool mounted on All Notes, without loading it for a list-only session.
  const note = route?.handle as typeof detailHandle | undefined;
  const [cachedNote, setCachedNote] = useState(note);
  if (note && note !== cachedNote) {
    setCachedNote(note);
  }

  return (
    <ViewBody>
      {cachedNote && <cachedNote.DetailPage pageId={route?.params.pageId} />}
      <Outlet />
    </ViewBody>
  );
};
