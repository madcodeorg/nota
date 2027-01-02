// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';

import { AIProvider } from '../../provider';
import { ContextEmbedStatus } from '../../provider/types';
import { AIChatComposer } from './ai-chat-composer';

// The shared test setup stubs the custom element registry. Use the DOM registry here.
vi.unstubAllGlobals();
class TestComposer extends AIChatComposer {}
customElements.define('nota-test-chat-composer', TestComposer);

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

test('multiple uploads share a session, complete, and are cleared on switching chats', async () => {
  const context = {
    createContext: vi.fn().mockResolvedValue('context'),
    getContextDocsAndFiles: vi.fn().mockResolvedValue({
      id: 'restored',
      docs: [{ id: 'restored-note', status: 'finished' }],
      files: [],
      tags: [],
      collections: [],
    }),
    addContextDoc: vi.fn(async ({ docId }) => ({
      id: docId,
      status: 'finished',
    })),
    addContextFile: vi.fn(async (file: File) => ({
      id: file.name,
      status: 'finished',
      blobId: 'blob',
    })),
    removeContextFile: vi.fn().mockResolvedValue(true),
  };
  vi.spyOn(AIProvider, 'context', 'get').mockReturnValue(
    context as unknown as typeof AIProvider.context
  );
  const composer = document.createElement(
    'nota-test-chat-composer'
  ) as TestComposer;
  const session = { sessionId: 'first' } as NonNullable<
    AIChatComposer['session']
  >;
  const create = vi.fn(async () => {
    composer.session = session;
    return session;
  });
  Object.assign(composer, {
    workspaceId: 'workspace',
    chatContextValue: { status: 'idle' },
    createSession: create,
  });
  document.body.append(composer);
  await composer.updateComplete;
  await Promise.all([
    composer['addChip']({ docId: 'note', state: 'processing' }),
    composer['addChip']({
      file: new File(['test'], 'a.txt'),
      state: 'processing',
    }),
    composer['addChip']({
      file: new File(['test'], 'b.txt'),
      state: 'processing',
    }),
  ]);
  expect(create).toHaveBeenCalledOnce();
  expect(context.createContext).toHaveBeenCalledOnce();
  expect(composer.chips).toMatchObject([
    { docId: 'note', state: 'finished' },
    { fileId: 'a.txt', state: 'finished' },
    { fileId: 'b.txt', state: 'finished' },
  ]);
  expect(composer['isContextProcessing']).toBe(false);
  await composer['removeChip'](composer.chips[1]);
  expect(context.removeContextFile).toHaveBeenCalledWith({
    contextId: 'context',
    fileId: 'a.txt',
  });
  composer.session = { ...session, sessionId: 'second' };
  await composer.updateComplete;
  await vi.waitFor(() =>
    expect(composer.chips).toMatchObject([
      { docId: 'restored-note', state: 'finished' },
    ])
  );
  expect(context.getContextDocsAndFiles).toHaveBeenCalledWith(
    'workspace',
    'second'
  );
});

test('waits for a chat to restore attachments before collecting the next prompt', async () => {
  const pending =
    Promise.withResolvers<BlockSuitePresets.AIDocsAndFilesContext>();
  const context = { getContextDocsAndFiles: vi.fn(() => pending.promise) };
  vi.spyOn(AIProvider, 'context', 'get').mockReturnValue(
    context as unknown as typeof AIProvider.context
  );
  const composer = document.createElement(
    'nota-test-chat-composer'
  ) as TestComposer;
  Object.assign(composer, {
    workspaceId: 'workspace',
    session: { sessionId: 'current' },
    chatContextValue: { status: 'idle' },
  });
  document.body.append(composer);
  await composer.updateComplete;
  const onSend = vi.fn(() => composer.chips);
  const ready = composer['waitForSelection']().then(onSend);
  await Promise.resolve();
  expect(onSend).not.toHaveBeenCalled();
  pending.resolve({
    id: 'loaded',
    docs: [{ id: 'plan', createdAt: 1, status: ContextEmbedStatus.finished }],
    files: [],
    tags: [],
    collections: [],
  });
  await expect(ready).resolves.toMatchObject([
    { docId: 'plan', state: 'finished' },
  ]);
});
