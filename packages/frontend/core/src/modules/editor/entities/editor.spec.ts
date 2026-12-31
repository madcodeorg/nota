// @vitest-environment happy-dom
import type { AffineEditorContainer } from '@nota/core/blocksuite/block-suite-editor';
import { Framework } from '@nota/infra';
import { describe, expect, test, vi } from 'vitest';

import { DocService } from '../../doc';
import { View } from '../../workbench/entities/view';
import { ViewScope } from '../../workbench/scopes/view';
import { WorkspaceService } from '../../workspace';
import { EditorScope } from '../scopes/editor';
import { Editor } from './editor';

vi.mock('../../doc', () => ({ DocService: class DocService {} }));
vi.mock('../../workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('../../comment/services/comment-panel-service', () => ({}));
vi.mock('../../comment/services/doc-comment-manager', () => ({}));
vi.mock('@blocksuite/affine/blocks/frame', () => ({}));
vi.mock('@blocksuite/affine/blocks/surface', () => ({}));
vi.mock('@blocksuite/affine/inlines/comment', () => ({
  findCommentedTexts: () => [],
}));
vi.mock('@blocksuite/affine/shared/selection', () => ({
  HighlightSelection: class {},
}));
vi.mock('@blocksuite/affine/shared/services', () => ({
  DocModeProvider: class {},
  findCommentedBlocks: () => [],
  findCommentedElements: () => [],
}));
vi.mock('@blocksuite/affine/std/gfx', () => ({
  GfxControllerIdentifier: Symbol(),
}));

function setup() {
  const framework = new Framework();
  framework.addValue(DocService, {
    doc: { id: 'a', getPrimaryMode: () => 'page' },
  } as unknown as DocService);
  framework.addValue(WorkspaceService, {
    workspace: { openOptions: {} },
  } as WorkspaceService);
  framework.entity(Editor, [DocService, WorkspaceService]).scope(EditorScope);
  framework.entity(View).scope(ViewScope);
  const provider = framework.provider();
  const editor = provider.createEntity(Editor);
  const view = provider.createEntity(View, {
    id: 'pane',
    defaultLocation: '/a',
  });
  const viewport = document.createElement('div');
  const selection = { create: vi.fn(), setGroup: vi.fn(), clear: vi.fn() };
  const container = {
    host: { std: { get: () => undefined, selection } },
  } as unknown as AffineEditorContainer;
  return { editor, view, viewport, selection, container };
}

describe('editor workbench bindings', () => {
  test('ignores both directions of query sync and scroll writes after navigation', () => {
    const { editor, view, viewport, container } = setup();
    editor.bindWorkbenchView(view);
    editor.bindEditorContainer(container, null, viewport);
    viewport.scrollTop = 23;
    viewport.dispatchEvent(new Event('scroll'));
    expect(view.getScrollPosition()).toBe(23);
    view.push('/a?blockIds=first');
    expect(editor.selector$.value?.blockIds).toEqual(['first']);

    view.push('/b?mode=edgeless&elementIds=other');
    expect(editor.mode$.value).toBe('page');
    expect(editor.selector$.value?.blockIds).toEqual(['first']);
    editor.setSelector({ blockIds: ['outgoing'] });
    expect(view.history.location.search).toBe(
      '?mode=edgeless&elementIds=other'
    );
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event('scroll'));
    expect(view.getScrollPosition()).toBeUndefined();
    expect(editor.scrollPosition.page).toBe(23);
    editor.dispose();
  });

  test('applies a fresh anchor on reuse and releases bindings and pending focus on disposal', () => {
    const { editor, view, viewport, selection, container } = setup();
    const unbindView = editor.bindWorkbenchView(view);
    const unbindContainer = editor.bindEditorContainer(
      container,
      null,
      viewport
    );
    editor.scrollPosition.page = 123;
    unbindContainer();
    unbindView();
    view.push('/a?blockIds=target');
    editor.bindWorkbenchView(view);
    editor.bindEditorContainer(container, null, viewport, () => true);
    unbindContainer();
    unbindView();
    expect(selection.setGroup).toHaveBeenCalledOnce();
    expect(editor.editorContainer$.value).toBe(container);
    expect(editor.workbenchView).toBe(view);

    const disposeScope = vi.spyOn(editor.scope, 'dispose');
    vi.useFakeTimers();
    try {
      editor.setSelector({ commentId: 'comment' });
      expect(selection.clear).toHaveBeenCalledOnce();
      editor.dispose();
      vi.runAllTimers();
      expect(disposeScope).toHaveBeenCalled();
      expect(editor.editorContainer$.value).toBeNull();
      expect(editor.workbenchView).toBeNull();
      view.push('/a?mode=edgeless');
      expect(editor.mode$.value).toBe('page');
      viewport.dispatchEvent(new Event('scroll'));
      expect(editor.scrollPosition.page).toBe(123);
    } finally {
      vi.useRealTimers();
    }
  });
});
