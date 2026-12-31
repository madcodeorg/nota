import { BlockStdScope } from '@blocksuite/affine/std';
import type { ExtensionType, Workspace } from '@blocksuite/affine/store';
import { createViewManager } from '@nota/core/blocksuite/manager/view';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useService } from '@nota/infra';
import { useMemo } from 'react';

let defaultPageExtensions: ExtensionType[] | null = null;
function getDefaultPageExtensions() {
  defaultPageExtensions ??= [
    ...createViewManager().config.init().value.get('page'),
  ];
  return defaultPageExtensions;
}

// Chat content renders through an editor host. When no live editor is open
// for the chat's note, a detached one is created for rendering and doc links.
export function createMockStd(workspace: Workspace, docId?: string) {
  workspace.meta.initialize();
  const doc = docId
    ? workspace.docs.get(docId)
    : workspace.docs.values().next().value;
  // Pass a stable store id so repeated opens reuse the cached Store instead of
  // leaking a fresh nanoid() Store on every doc switch.
  const store = doc?.getStore({ id: doc.id });
  if (!store) return null;
  const std = new BlockStdScope({
    store,
    extensions: getDefaultPageExtensions(),
  });
  std.render();
  return std;
}

// Created once per note and kept. It is never mounted, so calling unmount()
// would unbalance shared lifecycle state (for example the code highlighter's
// reference count) used by live editors.
export function useMockStd(docId?: string | null) {
  const workspace = useService(WorkspaceService).workspace;
  return useMemo(() => {
    // null means a live editor already owns this note. Workspace chat uses
    // undefined to request a host for the first available document.
    if (!workspace || docId === null) return null;
    return createMockStd(workspace.docCollection, docId);
  }, [docId, workspace]);
}
