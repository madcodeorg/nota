import type { DocsService } from '@nota/core/modules/doc';
import type { JournalService } from '@nota/core/modules/journal';
import type { Workbench } from '@nota/core/modules/workbench';
import {
  getAFFiNEWorkspaceSchema,
  type Workspace,
} from '@nota/core/modules/workspace';

async function loadMarkdownImportDeps() {
  const [{ MarkdownTransformer }, { getStoreManager }] = await Promise.all([
    import(
      /* webpackExports: ["MarkdownTransformer"] */
      '@blocksuite/affine/widgets/linked-doc'
    ),
    import('@nota/core/blocksuite/manager/store'),
  ]);
  return { MarkdownTransformer, getStoreManager };
}

export async function saveMarkdownAsNewNote({
  workspace,
  docsService,
  workbench,
  title,
  markdown,
  openAfterSave = true,
}: {
  workspace: Workspace;
  docsService: DocsService;
  workbench?: Workbench;
  title: string;
  markdown: string;
  openAfterSave?: boolean;
}): Promise<string> {
  const [{ MarkdownTransformer, getStoreManager }] = await Promise.all([
    loadMarkdownImportDeps(),
    workspace.engine.doc.waitForDocReady(workspace.id),
  ]);
  const docId = await MarkdownTransformer.importMarkdownToDoc({
    collection: workspace.docCollection,
    schema: getAFFiNEWorkspaceSchema(),
    markdown,
    extensions: getStoreManager().config.init().value.get('store'),
  });
  if (!docId) {
    throw new Error('Failed to create note from markdown.');
  }
  await docsService.changeDocTitle(docId, title);
  docsService.list.setPrimaryMode(docId, 'page');
  if (openAfterSave && workbench) {
    workbench.openDoc(docId);
  }
  return docId;
}

export async function appendMarkdownToTodayJournal({
  workspace,
  docsService,
  journalService,
  workbench,
  markdown,
  openAfterSave = true,
}: {
  workspace: Workspace;
  docsService: DocsService;
  journalService: JournalService;
  workbench?: Workbench;
  markdown: string;
  openAfterSave?: boolean;
}): Promise<string> {
  const [{ MarkdownTransformer, getStoreManager }] = await Promise.all([
    loadMarkdownImportDeps(),
    workspace.engine.doc.waitForDocReady(workspace.id),
  ]);
  const journalRecord = journalService.ensureJournalByDate(new Date());
  const { doc, release } = docsService.open(journalRecord.id);
  try {
    await doc.waitForSyncReady();
    const bsDoc = doc.blockSuiteDoc;
    bsDoc.load();
    const pageBlockId = bsDoc.getBlocksByFlavour('affine:page')[0]?.id;
    if (!pageBlockId) {
      throw new Error('Today journal page block is unavailable.');
    }
    const noteId = bsDoc.addBlock('affine:note', {}, pageBlockId);
    await MarkdownTransformer.importMarkdownToBlock({
      doc: bsDoc,
      blockId: noteId,
      markdown,
      extensions: getStoreManager().config.init().value.get('store'),
    });
  } finally {
    release();
  }
  if (openAfterSave && workbench) {
    workbench.openDoc(journalRecord.id);
  }
  return journalRecord.id;
}
