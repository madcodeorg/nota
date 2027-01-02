import type { Store } from '@blocksuite/affine/store';

import { extractMarkdownFromDoc } from '../../utils/extract';

export async function readAttachedNote(doc: Store | null) {
  if (!doc) throw new Error('An attached note is unavailable.');
  // Store.ready can be true while the saved blocks are still loading.
  const lease = doc.workspace.acquireDoc?.(doc.id);
  try {
    if (lease) await lease.ready;
    else if (!doc.ready) doc.load();
    return await extractMarkdownFromDoc(doc);
  } finally {
    lease?.release();
  }
}
