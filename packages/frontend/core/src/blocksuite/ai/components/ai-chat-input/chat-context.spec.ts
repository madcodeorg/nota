// @vitest-environment happy-dom
import { Signal } from '@preact/signals-core';
import { describe, expect, test, vi } from 'vitest';

import type { ChatChip, DocDisplayConfig } from '../ai-chat-chips/type';
import { collectChatContext } from './chat-context';

describe('chat input context', () => {
  const display = {
    getDocMeta: () => null,
    getTitle: (id: string) => id,
    getTagPageIds: () => ['one', 'two'],
    getCollectionPageIds: () => ['two', 'three'],
  } as unknown as DocDisplayConfig;

  test('uses live note text and adds each tagged or collected note once', async () => {
    const read = vi.fn(async (id: string) => 'content ' + id);
    const match = vi.fn();
    const { docs, files } = await collectChatContext(
      [
        {
          docId: 'one',
          state: 'finished',
          markdown: new Signal('unsynced edit'),
        },
        { tagId: 'tag', state: 'finished' },
        { collectionId: 'collection', state: 'finished' },
        { docId: 'unused', state: 'candidate' },
      ],
      display,
      read,
      match
    );
    expect(docs.map(doc => doc.docContent)).toEqual([
      'unsynced edit',
      'content two',
      'content three',
    ]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(match).not.toHaveBeenCalled();
    expect(files).toEqual([]);
  });

  test('includes both uploaded files and attachments selected from a note', async () => {
    const chips: ChatChip[] = [
      { file: new File([], 'plan.txt'), fileId: 'upload', state: 'finished' },
      {
        name: 'notes.pdf',
        sourceId: 'source',
        fileId: 'attachment',
        state: 'finished',
      },
    ];
    const matched = ['upload', 'attachment'].map(id => ({
      blobId: id,
      fileType: 'text/plain',
      fileName: id,
      fileContent: 'text ' + id,
    }));
    const match = vi.fn(async () => matched);
    const { files } = await collectChatContext(chips, display, vi.fn(), match);
    expect(files).toEqual(matched);
    expect(match).toHaveBeenCalledWith(['upload', 'attachment']);
    await expect(
      collectChatContext(chips, display, vi.fn(), async () => [])
    ).rejects.toThrow('unavailable');
  });

  test('does not send a question without a failed attachment', async () => {
    await expect(
      collectChatContext(
        [{ docId: 'gone', state: 'failed', tooltip: 'Missing note' }],
        display,
        vi.fn(),
        vi.fn()
      )
    ).rejects.toThrow('Missing note');
  });
});
