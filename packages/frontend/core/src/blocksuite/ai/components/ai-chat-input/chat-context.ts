import type { ChatChip, DocDisplayConfig } from '../ai-chat-chips/type';
import {
  isAttachmentChip,
  isCollectionChip,
  isDocChip,
  isFileChip,
  isTagChip,
} from '../ai-chat-chips/utils';

export async function collectChatContext(
  chips: ChatChip[],
  display: DocDisplayConfig,
  readDoc: (id: string) => Promise<string>,
  matchFiles: (
    fileIds: string[]
  ) => Promise<BlockSuitePresets.AIFileContextOption[]>
) {
  const docIds = new Set<string>();
  const markdown = new Map<string, string>();
  const fileIds: string[] = [];
  for (const chip of chips) {
    if (chip.state === 'candidate') continue;
    if (chip.state !== 'finished') {
      throw new Error(
        chip.tooltip ||
          'Wait for attachments to finish or remove failed attachments.'
      );
    }
    if (isDocChip(chip)) {
      docIds.add(chip.docId);
      if (chip.markdown?.value) markdown.set(chip.docId, chip.markdown.value);
    } else if (isTagChip(chip) || isCollectionChip(chip)) {
      const ids = isTagChip(chip)
        ? display.getTagPageIds(chip.tagId)
        : display.getCollectionPageIds(chip.collectionId);
      for (const id of ids) docIds.add(id);
    } else if (isFileChip(chip) || isAttachmentChip(chip)) {
      if (!chip.fileId) throw new Error('Reattach the missing file.');
      fileIds.push(chip.fileId);
    }
  }

  const docs: BlockSuitePresets.AIDocContextOption[] = [];
  for (const docId of docIds) {
    const meta = display.getDocMeta(docId);
    const docContent = markdown.get(docId) ?? (await readDoc(docId));
    docs.push({
      docId,
      docContent,
      docTitle: display.getTitle(docId),
      tags: meta?.tags?.map(id => display.getTagTitle(id)).join(',') ?? '',
      createDate: meta?.createDate
        ? new Date(meta.createDate).toISOString()
        : '',
      updatedDate: meta?.updatedDate
        ? new Date(meta.updatedDate).toISOString()
        : '',
    });
  }
  const files = fileIds.length ? await matchFiles(fileIds) : [];
  if (files.length !== fileIds.length)
    throw new Error(
      'An attached file is unavailable. Remove it or attach it again.'
    );
  return { docs, files };
}
