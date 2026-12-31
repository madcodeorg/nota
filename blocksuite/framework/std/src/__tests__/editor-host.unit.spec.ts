import {
  createAutoIncrementIdGenerator,
  TestWorkspace,
} from '@blocksuite/store/test';
import { describe, expect, test, vi } from 'vitest';

import { effects } from '../effects.js';
import { TextSelection } from '../selection/index.js';
import { TestEditorContainer } from './test-editor.js';
import {
  type HeadingBlockModel,
  HeadingBlockSchemaExtension,
  NoteBlockSchemaExtension,
  RootBlockSchemaExtension,
  SurfaceBlockSchemaExtension,
} from './test-schema.js';
import { testSpecs } from './test-spec.js';

effects();

const extensions = [
  RootBlockSchemaExtension,
  NoteBlockSchemaExtension,
  HeadingBlockSchemaExtension,
  SurfaceBlockSchemaExtension,
];

function createTestOptions() {
  const idGenerator = createAutoIncrementIdGenerator();
  return { id: 'test-collection', idGenerator };
}

function wait(time: number) {
  return new Promise(resolve => setTimeout(resolve, time));
}

describe('editor host', () => {
  test('inert and removed editors cannot reclaim keys or a pending selection', async () => {
    const collection = new TestWorkspace(createTestOptions());
    collection.meta.initialize();
    const mount = async (id: string) => {
      const doc = collection.createDoc(id);
      const store = doc.getStore({ extensions });
      doc.load();
      store.addBlock('test:page');
      const container = new TestEditorContainer();
      container.doc = store;
      container.specs = testSpecs;
      document.body.append(container);
      await container.updateComplete;
      await container.std.host.updateComplete;
      return container;
    };
    const first = await mount('first');
    const second = await mount('second');
    try {
      const a = first.std.host;
      const b = second.std.host;
      const onFirstKey = vi.fn();
      const onSecondKey = vi.fn();
      a.event.add('keyDown', onFirstKey);
      b.event.add('keyDown', onSecondKey);
      const sync = vi.spyOn(a.range, 'syncTextSelectionToRange');
      a.event.active = true;
      const selection = a.selection.create(TextSelection, {
        from: { blockId: a.store.root!.id, index: 0, length: 0 },
        to: null,
      });
      a.selection.setGroup('note', [selection]);
      first.inert = true;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      expect(onFirstKey).not.toHaveBeenCalled();
      b.event.active = true;
      a.event.active = true;
      await a.updateComplete;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      expect(sync).not.toHaveBeenCalled();
      expect(onFirstKey).not.toHaveBeenCalled();
      expect(onSecondKey).toHaveBeenCalledOnce();

      first.inert = false;
      a.event.active = true;
      expect(a.event.active).toBe(true);
      first.remove();
      expect(a.event.active).toBe(false);
      b.event.active = true;
      a.event.active = true;
      expect(b.event.active).toBe(true);
    } finally {
      first.remove();
      second.remove();
    }
  });

  test('editor host should rerender model when view changes', async () => {
    const collection = new TestWorkspace(createTestOptions());

    collection.meta.initialize();
    const doc = collection.createDoc('home');
    const store = doc.getStore({ extensions });
    doc.load();
    const rootId = store.addBlock('test:page');
    const noteId = store.addBlock('test:note', {}, rootId);
    const headingId = store.addBlock('test:heading', { type: 'h1' }, noteId);
    const headingBlock = store.getBlock(headingId)!;

    const editorContainer = new TestEditorContainer();
    editorContainer.doc = store;
    editorContainer.specs = testSpecs;

    document.body.append(editorContainer);

    await wait(50);
    let headingElm = editorContainer.std.view.getBlock(headingId);

    expect(headingElm!.tagName).toBe('TEST-H1-BLOCK');

    (headingBlock.model as HeadingBlockModel).props.type = 'h2';
    await wait(50);
    headingElm = editorContainer.std.view.getBlock(headingId);

    expect(headingElm!.tagName).toBe('TEST-H2-BLOCK');
  });
});
