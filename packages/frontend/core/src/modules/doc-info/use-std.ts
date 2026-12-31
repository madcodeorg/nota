import { BlockStdScope } from '@blocksuite/affine/std';
import type { ExtensionType, Store } from '@blocksuite/affine/store';
import { createViewManager } from '@nota/core/blocksuite/manager/view';
import { DebugLogger } from '@nota/debug';
import { useMemo } from 'react';

const logger = new DebugLogger('doc-info');
let defaultDocInfoExtensions: ExtensionType[] | null = null;
function getDefaultDocInfoExtensions() {
  defaultDocInfoExtensions ??= createViewManager()
    .config.init()
    .value.get('page');
  return defaultDocInfoExtensions;
}

// todo(pengx17): use rc pool?
export function createBlockStdScope(doc: Store) {
  logger.debug('createBlockStdScope', doc.id);
  const std = new BlockStdScope({
    store: doc,
    extensions: getDefaultDocInfoExtensions(),
  });
  return std;
}

export function useBlockStdScope(doc: Store) {
  return useMemo(() => createBlockStdScope(doc), [doc]);
}
