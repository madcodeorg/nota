// @vitest-environment happy-dom
import { writeMobileAISettings } from '@nota/core/mobile/modules/mobile-ai';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as Y from 'yjs';

import { Component as Chat } from '../pages/workspace/ai';

const { workspace, metas, guard, read, waitForLoad } = vi.hoisted(() => {
  const metas = [{ id: 'draft', title: 'Research', trash: false }];
  const read = vi.fn();
  const waitForLoad = vi.fn();
  return {
    metas,
    read,
    waitForLoad,
    guard: { can: vi.fn() },
    workspace: {
      id: 'personal',
      flavour: 'nota-sync',
      engine: {
        doc: { storage: { getDoc: read }, waitForDocLoaded: waitForLoad },
        indexer: { waitForCompleted: vi.fn(), search: vi.fn() },
      },
      docCollection: {
        meta: {
          getDocMeta: (id: string) => metas.find(meta => meta.id === id),
        },
        getDoc: vi.fn(),
      },
    },
  };
});

vi.mock('@nota/component', () => ({
  Button: ({ children }: ComponentProps<'button'>) => (
    <button>{children}</button>
  ),
  IconButton: ({
    onClick,
    'data-testid': id,
  }: ComponentProps<'button'> & { 'data-testid': string }) => (
    <button onClick={onClick} data-testid={id} />
  ),
  notify: { error: vi.fn() },
}));
vi.mock('@nota/core/components/hooks/use-block-suite-page-meta', () => ({
  useBlockSuiteDocMeta: () => metas,
}));
vi.mock('@nota/core/mobile/components/page', () => ({
  Page: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@nota/core/mobile/components/page-header', () => ({
  PageHeader: () => null,
}));
vi.mock('@nota/core/mobile/hooks/use-tablet-layout', () => ({
  useTabletShell: () => ({ isTablet: false }),
}));
vi.mock('@nota/core/mobile/utils/preload-doc', () => ({}));
vi.mock('@nota/core/modules/dialogs', () => ({ WorkspaceDialogService: {} }));
vi.mock('@nota/core/modules/doc', () => ({ DocsService: {} }));
vi.mock('@nota/core/modules/journal', () => ({ JournalService: {} }));
vi.mock('@nota/core/modules/permissions', () => ({ GuardService: guard }));
vi.mock('@nota/core/modules/workbench', () => ({ WorkbenchService: {} }));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: { workspace },
}));
vi.mock('@nota/infra', () => ({
  useService: (service: unknown) => service,
  useServiceOptional: (service: unknown) => service,
}));
vi.mock('@nota/track', () => ({ countFeature: vi.fn() }));

const provider = vi.fn<typeof fetch>();

function addBlock(doc: Y.Doc, flavour: string, text: string) {
  const block = new Y.Map();
  block.set('sys:flavour', flavour);
  block.set('prop:text', new Y.Text(text));
  const blocks = doc.getMap('blocks');
  blocks.set(String(blocks.size), block);
}

function note(...paragraphs: string[]) {
  const doc = new Y.Doc();
  for (const text of paragraphs) {
    addBlock(doc, 'affine:paragraph', text);
  }
  return doc;
}

function ask(query = 'quasar') {
  const view = render(<Chat />);
  fireEvent.change(screen.getByTestId('mobile-ai-input'), {
    target: { value: query },
  });
  fireEvent.click(screen.getByTestId('mobile-ai-send'));
  return view;
}

async function systemPrompt() {
  await screen.findByText('Answer');
  const init = provider.mock.calls[0][1];
  return JSON.parse(String(init?.body)).messages[0].content as string;
}

beforeEach(() => {
  workspace.flavour = 'nota-sync';
  workspace.engine.indexer.waitForCompleted.mockRejectedValue(
    new Error('Index rebuilding')
  );
  metas.splice(0, metas.length, {
    id: 'draft',
    title: 'Research',
    trash: false,
  });
  workspace.docCollection.getDoc.mockReturnValue({
    ready: false,
    getStore: () => null,
  });
  writeMobileAISettings({
    provider: 'custom',
    baseUrl: 'http://localhost/v1',
    useWorkspaceSearch: true,
  });
  provider.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: 'Answer' } }] })
  );
  vi.stubGlobal('fetch', provider);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function addUnrelatedNotes() {
  for (let i = 0; i < 80; i++) {
    metas.push({ id: String(i), title: 'Other', trash: false });
  }
}

test.each([{ isComposing: true }, { keyCode: 229 }, { shiftKey: true }])(
  'Enter with %j keeps the default action and draft until plain Enter sends',
  async modifiers => {
    writeMobileAISettings({ useWorkspaceSearch: false });
    render(<Chat />);
    const input = screen.getByTestId<HTMLTextAreaElement>('mobile-ai-input');
    fireEvent.change(input, { target: { value: '東京' } });

    expect(fireEvent.keyDown(input, { key: 'Enter', ...modifiers })).toBe(true);
    expect(input.value).toBe('東京');
    expect(screen.queryByTestId('mobile-ai-stop')).toBeNull();
    expect(provider).not.toHaveBeenCalled();

    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    await screen.findByText('Answer');
    expect(provider).toHaveBeenCalledOnce();
    expect(input.value).toBe('');
  }
);

test('a body-only match in an unopened note reaches the provider while the index is rebuilding', async () => {
  addUnrelatedNotes();
  const saved = note('A bright quasar');
  read.mockResolvedValueOnce({ bin: Y.encodeStateAsUpdate(saved) });
  saved.destroy();
  ask();
  expect(await systemPrompt()).toContain('[1] Research\nA bright quasar');
  expect(screen.getByText('Research')).toBeTruthy();
  expect(workspace.engine.indexer.waitForCompleted).toHaveBeenCalledOnce();
  expect(workspace.engine.indexer.search).not.toHaveBeenCalled();
  expect(guard.can).not.toHaveBeenCalled();
});

test.each(['affine:list', 'affine:code'])(
  'cites an unopened note matched only in an indexed %s block',
  async flavour => {
    addUnrelatedNotes();
    const { indexer } = workspace.engine;
    indexer.waitForCompleted.mockResolvedValue(undefined);
    indexer.search.mockResolvedValue({
      nodes: [{ fields: { docId: 'draft' } }],
    });
    const saved = note('Observations');
    addBlock(saved, flavour, 'Locate the quasar');
    read.mockResolvedValue({ bin: Y.encodeStateAsUpdate(saved) });
    saved.destroy();
    ask();
    expect(await systemPrompt()).toContain(
      '[1] Research\nObservations Locate the quasar'
    );
    expect(screen.getByText('Research')).toBeTruthy();
    expect(read).toHaveBeenCalledOnce();
  }
);

test.each(['项目计划', '星', 'आकाश'])(
  'matches the title %s even when the local index misses it',
  async title => {
    addUnrelatedNotes();
    metas[0].title = title;
    const { indexer } = workspace.engine;
    indexer.waitForCompleted.mockResolvedValue(undefined);
    indexer.search.mockResolvedValue({ nodes: [] });
    ask(title);
    expect(await systemPrompt()).toContain('[1] ' + title);
    expect(read).toHaveBeenCalledOnce();
  }
);

test('matches a non-Latin query against live text across case and Unicode normalization', async () => {
  const live = note('Новыи\u0306 проект');
  workspace.docCollection.getDoc.mockReturnValue({
    ready: true,
    spaceDoc: live,
  });
  ask('НОВЫЙ');
  const prompt = await systemPrompt();
  live.destroy();
  expect(prompt).toContain('[1] Research\nНовыи\u0306 проект');
});

test('awaits live content for a title match and excludes trashed and denied notes', async () => {
  workspace.flavour = 'cloud';
  metas.push(
    { id: 'trash', title: 'Research trash', trash: true },
    { id: 'hidden', title: 'Research secret', trash: false }
  );
  guard.can.mockImplementation(async (_, id) => id === 'draft');
  const live = new Y.Doc();
  workspace.docCollection.getDoc.mockReturnValue({
    ready: true,
    spaceDoc: live,
    getStore: () => null,
  });
  waitForLoad.mockImplementation(async () => {
    const saved = note('Latest edits');
    Y.applyUpdate(live, Y.encodeStateAsUpdate(saved));
    saved.destroy();
  });
  ask('Research');
  const prompt = await systemPrompt();
  live.destroy();
  expect(prompt).toContain('[1] Research\nLatest edits');
  expect(prompt).not.toContain('secret');
  expect(guard.can).not.toHaveBeenCalledWith('Doc_Read', 'trash');
  expect(read).not.toHaveBeenCalled();
});

test('a late match in a long live paragraph reaches the provider and citations', async () => {
  const live = note('Introduction '.repeat(60) + 'A bright QUASAR at dusk.');
  workspace.docCollection.getDoc.mockReturnValue({
    ready: true,
    spaceDoc: live,
  });
  ask();
  const prompt = await systemPrompt();
  live.destroy();
  expect(prompt).toContain('A bright QUASAR at dusk.');
  expect(prompt).not.toContain('Introduction '.repeat(40));
  expect(screen.getByText('Research')).toBeTruthy();
});

test('terms in different passages count toward the same note before the citation limit', async () => {
  for (let i = 0; i < 5; i++) {
    metas.push({ id: String(i), title: 'Other', trash: false });
  }
  const both = note('Drive'.padEnd(900, '.') + 'roadmap');
  const single = note('Drive');
  read.mockImplementation(async id => ({
    bin: Y.encodeStateAsUpdate(id === 'draft' ? both : single),
  }));
  ask('drive roadmap');
  const prompt = await systemPrompt();
  both.destroy();
  single.destroy();
  expect(prompt).toContain('[1] Research\nDrive');
});

test('disabled workspace search skips storage and omits citations', async () => {
  writeMobileAISettings({ useWorkspaceSearch: false });
  ask('Research');
  expect(await systemPrompt()).not.toContain('Workspace context');
  expect(read).not.toHaveBeenCalled();
  expect(workspace.engine.indexer.search).not.toHaveBeenCalled();
  expect(workspace.docCollection.getDoc).not.toHaveBeenCalled();
});

test('a ready local index limits saved reads to matching notes and excludes stale hits', async () => {
  addUnrelatedNotes();
  const { indexer } = workspace.engine;
  indexer.waitForCompleted.mockResolvedValue(undefined);
  indexer.search.mockResolvedValue({
    nodes: [
      { fields: { docId: 'deleted' } },
      { fields: { docId: ['draft'] } },
      { fields: { docId: 'draft' } },
    ],
  });
  const saved = note('Introduction '.repeat(60), 'A bright quasar');
  read.mockResolvedValue({ bin: Y.encodeStateAsUpdate(saved) });
  saved.destroy();
  ask();
  expect(await systemPrompt()).toContain('A bright quasar');
  expect(indexer.search).toHaveBeenCalledWith(
    'block',
    {
      type: 'boolean',
      occur: 'should',
      queries: [{ type: 'match', field: 'content', match: 'quasar' }],
    },
    expect.objectContaining({ prefer: 'local' })
  );
  expect(read).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledWith('draft');
});

test('turning off workspace context during a pending read omits the note', async () => {
  const pending = Promise.withResolvers<null>();
  read.mockReturnValue(pending.promise);
  ask('Research');
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
  await act(async () => {
    writeMobileAISettings({ useWorkspaceSearch: false });
    pending.resolve(null);
  });
  expect(await systemPrompt()).not.toContain('Workspace context');
});

test('a note trashed during retrieval is excluded from the provider request', async () => {
  read.mockImplementation(async () => {
    metas[0].trash = true;
    return null;
  });
  ask('Research');
  expect(await systemPrompt()).not.toContain('Research');
  expect(read).toHaveBeenCalledOnce();
});

test.each(['stop', 'unmount'])(
  '%s during retrieval prevents a late provider request',
  async action => {
    const pending = Promise.withResolvers<null>();
    read.mockReturnValue(pending.promise);
    const view = ask('Research');
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    if (action === 'stop') {
      fireEvent.click(screen.getByTestId('mobile-ai-stop'));
      expect(screen.getByTestId('mobile-ai-send')).toBeTruthy();
      expect(screen.getByDisplayValue('Research')).toBeTruthy();
    } else view.unmount();
    await act(async () => pending.resolve(null));
    expect(provider).not.toHaveBeenCalled();
    expect(localStorage.getItem('nota:mobile-ai-sessions:personal')).toBeNull();
  }
);
