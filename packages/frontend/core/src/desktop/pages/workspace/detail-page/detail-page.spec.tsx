// @vitest-environment happy-dom
import { LiveData, useLiveData, useServices } from '@nota/infra';
import { act, cleanup, render } from '@testing-library/react';
import { type PropsWithChildren, useLayoutEffect, useRef } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { AIProvider } from '../../../../blocksuite/ai/provider/ai-provider';
import type { PageDetailEditorProps } from '../../../../components/page-detail-editor';
import { EditorService } from '../../../../modules/editor';
import {
  ViewBodyTarget,
  ViewIslandRegistryProvider,
} from '../../../../modules/workbench/view/view-islands';
import { workbenchRoutes } from '../../../workbench-router';

const { services, empty, pass } = vi.hoisted(() => ({
  services: new Map<string, unknown>(),
  empty: () => null,
  pass: ({ children }: PropsWithChildren) => children,
}));

vi.mock('@nota/infra', async importOriginal => {
  const { createContext, useContext } = await import('react');
  const scope = createContext<ReturnType<typeof makeEditor> | null>(null);
  return {
    ...(await importOriginal<object>()),
    FrameworkScope: ({
      children,
      scope: value,
    }: PropsWithChildren<{ scope: ReturnType<typeof makeEditor> }>) => (
      <scope.Provider value={value}>{children}</scope.Provider>
    ),
    useService: (key: string) => services.get(key),
    useServices: () => {
      const editor = useContext(scope)!;
      return {
        docService: { doc: editor.doc },
        editorService: { editor },
        viewService: services.get('view'),
        workbenchService: { workbench },
        workspaceService: services.get('workspace'),
        globalContextService: { globalContext },
      };
    },
  };
});
vi.mock('../all-page/all-page', () => ({ Component: () => 'All Notes' }));
vi.mock('../chat/index', () => ({ Component: () => 'Chat' }));
vi.mock('@nota/core/modules/workbench/services/view', () => ({
  ViewService: 'view',
}));
vi.mock('@nota/core/modules/workbench/services/workbench', () => ({
  WorkbenchService: 'workbench',
}));
vi.mock('@nota/core/modules/workbench', () => ({
  ViewService: 'view',
  WorkbenchService: 'workbench',
  ViewHeader: empty,
  ViewSidebarTab: empty,
  useIsActiveView: () => useLiveData(workbench.activeView$) === view,
}));
vi.mock('@nota/core/modules/doc', () => ({
  DocsService: 'docs',
  DocService: 'doc',
}));
vi.mock('@nota/core/modules/editor', () => ({
  EditorsService: 'editors',
  EditorService: 'editor',
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: 'workspace',
  isUserOwnedWorkspaceFlavour: () => true,
}));
vi.mock('@nota/core/modules/cloud', () => ({ ServerService: 'cloud' }));
vi.mock('@nota/core/modules/feature-flag', () => ({
  FeatureFlagService: 'flags',
}));
vi.mock('@nota/core/modules/journal', () => ({ JournalService: 'journal' }));
vi.mock('@nota/core/modules/quicksearch', () => ({
  RecentDocsService: 'recent',
}));
vi.mock('@nota/core/modules/global-context', () => ({
  GlobalContextService: 'context',
}));
vi.mock('@nota/core/modules/peek-view', () => ({ PeekViewService: 'peek' }));
vi.mock('@nota/core/components/guard', () => ({
  useGuard: (_: string, id: string) => useLiveData(access.get(id)!),
}));
vi.mock('@nota/core/components/hooks/nota/use-app-setting-helper', () => ({
  useAppSettingHelper: () => ({ appSettings: {} }),
}));
vi.mock(
  '@nota/core/components/hooks/nota/use-register-blocksuite-editor-commands',
  () => ({
    useRegisterBlocksuiteEditorCommands(
      editor: ReturnType<typeof makeEditor>,
      active: boolean
    ) {
      useLayoutEffect(() => {
        if (!active) return;
        commands.add(editor.doc.id);
        return () => {
          commands.delete(editor.doc.id);
        };
      }, [editor, active]);
    },
  })
);
vi.mock('@nota/core/components/root-app-sidebar/ai-panel-slot', () => ({
  get activeDocEditor$() {
    return activeEditor$;
  },
  linkSidebarChat: vi.fn(),
}));
vi.mock(
  '@nota/core/blocksuite/ai',
  () => import('../../../../blocksuite/ai/provider/ai-provider')
);
vi.mock('@nota/core/components/page-detail-editor', () => ({
  PageDetailEditor({ onLoad }: PageDetailEditorProps) {
    const { editorService } = useServices({ EditorService });
    renderEditor(editorService.editor.doc.id);
    const container = editorService.editor.editorContainer$.value!;
    const root = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
      root.current!.append(container.host!);
    }, [container]);
    useLayoutEffect(() => onLoad?.(container), [container, onLoad]);
    return <div ref={root} />;
  },
}));
vi.mock('@nota/component', () => ({
  Scrollable: { Root: pass, Viewport: pass, Scrollbar: empty },
}));
vi.mock('@nota/component/page-detail-skeleton', () => ({
  PageDetailLoading: empty,
}));
vi.mock('@nota/core/components/affine/affine-error-boundary', () => ({
  AffineErrorBoundary: pass,
}));
vi.mock('@nota/core/components/affine/page-history-modal', () => ({
  GlobalPageHistoryModal: empty,
}));
vi.mock('@nota/core/components/top-tip', () => ({ TopTip: empty }));
vi.mock('@nota/core/components/pure/trash-page-footer', () => ({
  TrashPageFooter: empty,
}));
vi.mock('@nota/core/components/comment/sidebar', () => ({
  CommentSidebar: empty,
}));
vi.mock('@nota/core/components/properties/sidebar', () => ({
  WorkspacePropertySidebar: empty,
}));
vi.mock('@nota/core/blocksuite/outline-viewer', () => ({
  EditorOutlineViewer: empty,
}));
vi.mock('@nota/core/utils', () => ({}));
vi.mock('@blocksuite/affine/inlines/reference', () => ({
  RefNodeSlotsProvider: class {},
}));
vi.mock('@blocksuite/affine/shared/commands', () => ({
  focusBlockEnd: vi.fn(),
}));
vi.mock('@blocksuite/affine/shared/utils', () => ({
  getLastNoteBlock: () => null,
}));
vi.mock('../../404', () => ({ PageNotFound: () => 'unavailable' }));
vi.mock('./detail-page-header', () => ({ DetailPageHeader: empty }));
vi.mock('./tabs/adapter', () => ({ EditorAdapterPanel: empty }));
vi.mock('./tabs/frame', () => ({ EditorFramePanel: empty }));
vi.mock('./tabs/journal', () => ({ EditorJournalPanel: empty }));
vi.mock('./tabs/outline', () => ({ EditorOutlinePanel: empty }));

const view = { id: 'pane', history: { location: { pathname: '/a' } } };
const workbench = {
  activeView$: new LiveData<typeof view | null>(view),
  openSidebar: vi.fn(),
};
const globalContext = {
  docId: { set: vi.fn() },
  isDoc: { set: vi.fn() },
  docMode: { set: vi.fn() },
  isTrashDoc: { set: vi.fn() },
};
const commands = new Set<string>();
const renderEditor = vi.fn<(id: string) => void>();
const priorities = new Set<string>();
const activeEditor$ = new LiveData<{ host: object } | null>(null);
const slots = AIProvider.slots;
class TestDocList {
  readonly isReady$ = new LiveData(true);
  readonly records = new Map<string, LiveData<object | undefined>>();

  doc$(id: string) {
    return this.records.get(id)!;
  }
}

class TestJournalService {
  readonly date$ = new LiveData<string | undefined>(undefined);

  journalDate$() {
    return this.date$;
  }
}

const list = new TestDocList();
const journal = new TestJournalService();
const access = new Map<string, LiveData<boolean | undefined>>();
const workspace = {
  id: 'one',
  engine: {
    doc: {
      addPriority(id: string) {
        priorities.add(id);
        return () => {
          priorities.delete(id);
        };
      },
    },
  },
};

function makeEditor(id: string) {
  const doc = {
    id,
    record: list.doc$(id).value,
    meta$: new LiveData({ trash: false }),
    locked$: new LiveData(false),
  };
  const host = document.createElement('editor-host');
  const container = {
    host,
    get isConnected() {
      return host.isConnected;
    },
    std: { getOptional: () => undefined, command: { exec: vi.fn() } },
  };
  const editor = {
    doc,
    mode$: new LiveData('page'),
    editorContainer$: new LiveData(container),
    selector$: new LiveData<{ blockIds?: string[] }>({}),
    scrollPosition: { page: null },
    bindEditorContainer: vi.fn(() => vi.fn()),
    bindWorkbenchView: vi.fn(),
    dispose: vi.fn(),
    release: vi.fn(),
    get scope(): unknown {
      return editor;
    },
  };
  return editor;
}
const editors = new Map<string, ReturnType<typeof makeEditor>>();
const open = vi.fn((id: string) => {
  const editor = makeEditor(id);
  editors.set(id, editor);
  return {
    doc: Object.assign(editor.doc, {
      scope: { get: () => ({ createEditor: () => editor }) },
    }),
    release: editor.release,
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  workspace.id = 'one';
  workbench.activeView$.next(view);
  editors.clear();
  for (const id of ['a', 'b', 'c', 'd', 'e']) {
    list.records.set(id, new LiveData<object | undefined>({}));
    access.set(id, new LiveData<boolean | undefined>(true));
  }
  services.set('view', { view });
  services.set('workspace', { workspace });
  services.set('docs', { open, list });
  services.set('cloud', {
    server: { config$: new LiveData({ features: [] }) },
  });
  services.set('flags', {
    flags: { enable_adapter_panel: {}, enable_view_analytics_panel: {} },
  });
  services.set('recent', { addRecentDoc: vi.fn() });
  journal.date$.next(undefined);
  services.set('journal', journal);
  services.set('peek', {});
});
afterEach(cleanup);

async function renderPage(id: string) {
  view.history.location.pathname = '/' + id;
  const router = createMemoryRouter(workbenchRoutes, {
    initialEntries: [view.history.location.pathname],
  });
  const result = render(
    <ViewIslandRegistryProvider>
      <RouterProvider router={router} />
      <ViewBodyTarget viewId={view.id} />
    </ViewIslandRegistryProvider>
  );
  await act(() => vi.dynamicImportSettled());
  return {
    ...result,
    async visit(id: string) {
      view.history.location.pathname = '/' + id;
      await act(() => router.navigate(view.history.location.pathname));
      await act(() => vi.dynamicImportSettled());
    },
  };
}

test('All Notes keeps editor hosts, deactivates all notes and releases missing slots', async () => {
  const { container, visit } = await renderPage('all');
  expect(container.textContent).toBe('All Notes');
  expect(open).not.toHaveBeenCalled();
  await visit('a');
  const a = editors.get('a')!;
  const host = a.editorContainer$.value.host;
  await visit('b');
  const b = editors.get('b')!;
  await visit('all');
  expect(container.textContent).toBe('All Notes');
  expect(host.isConnected).toBe(true);
  expect(host.closest('[inert]')).toBeTruthy();
  expect(activeEditor$.value).toBeNull();
  expect(commands.size).toBe(0);
  expect(priorities.size).toBe(0);
  expect(globalContext.docId.set).toHaveBeenLastCalledWith(null);
  expect(localStorage.getItem('last_page_id')).toBe('b');
  act(() => access.get('b')!.next(false));
  expect(b.release).toHaveBeenCalledOnce();
  expect(container.querySelector('[data-keep-alive-page-id="b"]')).toBeNull();
  await visit('a');
  expect(activeEditor$.value?.host).toBe(host);
  expect(host.closest('[inert]')).toBeNull();
  expect(open).toHaveBeenCalledTimes(2);
  expect([...commands]).toEqual(['a']);
  expect([...priorities]).toEqual(['a']);
  await visit('all');
  act(() => list.doc$('a').next(undefined));
  expect(a.release).toHaveBeenCalledOnce();
  expect(host.isConnected).toBe(false);
  expect(container.querySelector('[data-keep-alive-page-id]')).toBeNull();
});

test('leaving the notes layout releases the pool', async () => {
  const { container, visit } = await renderPage('a');
  const a = editors.get('a')!;
  await visit('all');
  await visit('chat');
  expect(container.textContent).toBe('Chat');
  expect(a.dispose).toHaveBeenCalledOnce();
  expect(a.release).toHaveBeenCalledOnce();
});

test('retains stable DOM in visit order, evicts the least recent of four and releases on exit', async () => {
  const { container, visit, unmount } = await renderPage('a');
  const pages = () =>
    Array.from(
      container.querySelectorAll<HTMLElement>('[data-keep-alive-page-id]')
    );
  const first = pages()[0];
  expect(editors.get('a')!.bindWorkbenchView).toHaveBeenCalledBefore(
    renderEditor
  );
  await visit('b');
  renderEditor.mockClear();
  await visit('c');
  expect(renderEditor).not.toHaveBeenCalledWith('a');
  await visit('d');
  await visit('a');
  expect(pages()[0]).toBe(first);
  expect(editors.get('a')!.bindWorkbenchView).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenCalledTimes(4);
  await visit('e');
  expect(pages().map(el => el.dataset.keepAlivePageId)).toEqual([
    'a',
    'c',
    'd',
    'e',
  ]);
  expect(first.hasAttribute('inert')).toBe(true);
  expect(editors.get('b')!.dispose).toHaveBeenCalledOnce();
  expect(editors.get('b')!.release).toHaveBeenCalledOnce();
  expect([...commands]).toEqual(['e']);
  expect([...priorities]).toEqual(['e']);
  unmount();
  expect(activeEditor$.value).toBeNull();
  expect(commands.size).toBe(0);
  expect(priorities.size).toBe(0);
  for (const editor of editors.values()) {
    expect(editor.dispose).toHaveBeenCalledOnce();
    expect(editor.release).toHaveBeenCalledOnce();
  }
});

test('only the active pane handles its own new AI requests and a workspace change remounts the same ID', async () => {
  const { visit } = await renderPage('a');
  const a = editors.get('a')!;
  const request = a.editorContainer$.value;
  slots.requestOpenWithChat.next(request);
  expect(workbench.openSidebar).toHaveBeenCalledOnce();
  await visit('b');
  expect(slots.requestOpenWithChat.value).toBeNull();
  slots.requestSendWithChat.next({ host: request.host, input: 'late' });
  expect(slots.requestSendWithChat.value).toBeNull();
  await visit('a');
  expect(activeEditor$.value).toBe(request);
  expect(workbench.openSidebar).toHaveBeenCalledOnce();
  act(() => workbench.activeView$.next(null));
  expect(activeEditor$.value).toBeNull();
  expect(commands.size).toBe(0);
  slots.requestOpenWithChat.next(request);
  expect(slots.requestOpenWithChat.value).toBeNull();
  act(() => workbench.activeView$.next(view));
  workspace.id = 'two';
  await visit('a');
  expect(a.dispose).toHaveBeenCalledOnce();
  slots.requestOpenWithChat.next(request);
  expect(slots.requestOpenWithChat.value).toBeNull();
  expect(activeEditor$.value).toBe(editors.get('a')!.editorContainer$.value);
  expect(activeEditor$.value).not.toBe(request);
});

test('journal focus respects live navigation, explicit anchors and cached revisits', async () => {
  journal.date$.next('2026-01-01');
  vi.useFakeTimers();
  try {
    const { visit } = await renderPage('a');
    const a = editors.get('a')!.editorContainer$.value;
    view.history.location.pathname = '/b';
    vi.runAllTimers();
    expect(a.std.command.exec).not.toHaveBeenCalled();
    await visit('b');
    const b = editors.get('b')!;
    b.selector$.next({ blockIds: ['target'] });
    vi.runAllTimers();
    expect(b.editorContainer$.value.std.command.exec).not.toHaveBeenCalled();
    await visit('a');
    vi.runAllTimers();
    expect(a.std.command.exec).not.toHaveBeenCalled();
    await visit('c');
    vi.runAllTimers();
    expect(
      editors.get('c')!.editorContainer$.value.std.command.exec
    ).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('defers opening a note if access arrives after leaving it', async () => {
  access.get('a')!.next(undefined);
  const { visit } = await renderPage('a');
  await visit('b');
  act(() => access.get('a')!.next(true));
  expect(editors.has('a')).toBe(false);
  expect([...priorities]).toEqual(['b']);
  await visit('a');
  expect(editors.has('a')).toBe(true);
  expect([...priorities]).toEqual(['a']);
});

test('waits for access and drops denied or deleted notes immediately', async () => {
  access.get('a')!.next(undefined);
  const { container, visit } = await renderPage('a');
  expect(open).not.toHaveBeenCalled();
  expect(priorities.size).toBe(0);
  act(() => access.get('a')!.next(true));
  expect([...priorities]).toEqual(['a']);
  const a = editors.get('a')!;
  await visit('b');
  act(() => access.get('a')!.next(false));
  expect(a.release).toHaveBeenCalledOnce();
  expect(container.querySelector('[data-keep-alive-page-id="a"]')).toBeNull();
  act(() => list.doc$('b').next(undefined));
  expect(editors.get('b')!.dispose).toHaveBeenCalledOnce();
  expect(container.textContent).toContain('unavailable');
  expect(priorities.size).toBe(0);
  expect(activeEditor$.value).toBeNull();
});
