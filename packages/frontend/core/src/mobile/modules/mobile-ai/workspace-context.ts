import type { DocMeta } from '@blocksuite/affine/store';
import type { GuardService } from '@nota/core/modules/permissions';
import type { Workspace } from '@nota/core/modules/workspace';
import { isUserOwnedWorkspaceFlavour } from '@nota/core/modules/workspace/metadata';
import { applyUpdate, Doc as YDoc, type Map as YMap } from 'yjs';

export interface MobileWorkspaceDocCandidate {
  id: string;
  title: string;
  snippet?: string;
}

export interface MobileWorkspaceCitation {
  docId: string;
  title: string;
  snippet: string;
}

export interface MobileWorkspaceContextResult {
  contextText: string;
  citations: MobileWorkspaceCitation[];
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9\u00c0-\u024f]+/i)
    .map(token => token.trim())
    .filter(token => token.length >= 2);
}

function paragraphSnippet(doc: YDoc) {
  let snippet = '';
  for (const block of doc.getMap<YMap<unknown>>('blocks').values()) {
    if (block.get('sys:flavour') !== 'affine:paragraph') continue;
    const text = block.get('prop:text')?.toString();
    if (!text) continue;
    snippet += (snippet ? ' ' : '') + text;
    if (snippet.length >= 600) break;
  }
  return snippet.slice(0, 600);
}

async function readSnippet(
  workspace: Workspace,
  id: string,
  signal: AbortSignal
) {
  const live = workspace.docCollection.getDoc(id);
  if (live?.ready) {
    await workspace.engine.doc.waitForDocLoaded(id, signal);
    return paragraphSnippet(live.spaceDoc);
  }

  // Unopened docs have an empty frontend Y.Doc. Read their saved state without
  // attaching an editor store or connecting every note to the live workspace.
  const record = await workspace.engine.doc.storage.getDoc(id);
  if (!record || signal.aborted) return '';
  const doc = new YDoc({ guid: id });
  try {
    applyUpdate(doc, record.bin);
    return paragraphSnippet(doc);
  } finally {
    doc.destroy();
  }
}

const READ_BATCH_SIZE = 4;

async function matchingNotes(
  workspace: Workspace,
  metas: DocMeta[],
  tokens: string[],
  signal: AbortSignal
) {
  if (metas.length <= 50) return metas;
  const { indexer } = workspace.engine;
  try {
    // A cold or paused index can miss saved notes. Fall back to storage if
    // the local crawler is still working, without waiting for a full rebuild.
    await indexer.waitForCompleted(AbortSignal.timeout(150));
    if (signal.aborted) return [];
    const { nodes } = await indexer.search(
      'block',
      {
        type: 'boolean',
        occur: 'should',
        queries: tokens.map(match => ({
          type: 'match',
          field: 'content',
          match,
        })),
      },
      { prefer: 'local', fields: ['docId'], pagination: { limit: 100 } }
    );
    const matches = new Set(nodes.flatMap(node => node.fields.docId));
    // The index can lag behind a rename or an in-memory edit.
    return metas.filter(({ id, title }) => {
      const name = (title || 'Untitled').toLowerCase();
      return (
        matches.has(id) ||
        tokens.some(token => name.includes(token)) ||
        workspace.docCollection.getDoc(id)?.ready
      );
    });
  } catch {
    return metas;
  }
}

export async function loadMobileWorkspaceContext(
  query: string,
  workspace: Workspace,
  metas: DocMeta[],
  guard: GuardService | undefined,
  signal: AbortSignal
): Promise<MobileWorkspaceContextResult> {
  const snippets = new Map<string, string>();
  const owned = isUserOwnedWorkspaceFlavour(workspace.flavour);
  const tokens = [...new Set(tokenize(query))];
  if (!tokens.length) return { contextText: '', citations: [] };
  const notes = await matchingNotes(
    workspace,
    metas.filter(meta => !meta.trash),
    tokens,
    signal
  );

  for (let i = 0; i < notes.length; i += READ_BATCH_SIZE) {
    if (signal.aborted) break;
    await Promise.all(
      notes.slice(i, i + READ_BATCH_SIZE).map(async ({ id }) => {
        try {
          if (!owned && !(await guard?.can('Doc_Read', id))) return;
          if (signal.aborted) return;
          snippets.set(id, await readSnippet(workspace, id, signal));
        } catch {
          // Skip unavailable notes and failed access checks independently.
        }
      })
    );
  }

  // A note can be renamed, removed or trashed while other notes are loading.
  if (signal.aborted) return { contextText: '', citations: [] };
  const candidates: MobileWorkspaceDocCandidate[] = [];
  for (const [id, snippet] of snippets) {
    const meta = workspace.docCollection.meta.getDocMeta(id);
    if (meta && !meta.trash)
      candidates.push({ id, title: meta.title, snippet });
  }
  return buildMobileWorkspaceContext(query, candidates);
}

export function buildMobileWorkspaceContext(
  query: string,
  docs: MobileWorkspaceDocCandidate[],
  limit = 5
): MobileWorkspaceContextResult {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 || docs.length === 0 || limit <= 0) {
    return { contextText: '', citations: [] };
  }

  const scored: Array<{
    score: number;
    doc: MobileWorkspaceDocCandidate;
    snippet: string;
  }> = [];

  for (const doc of docs) {
    const title = (doc.title || 'Untitled').trim();
    const snippet = (doc.snippet || '').trim();
    const lowerTitle = title.toLowerCase();
    const lowerSnippet = snippet.toLowerCase();

    let score = 0;
    for (const token of queryTokens) {
      if (lowerTitle.includes(token)) {
        score += 3;
      }
      if (lowerSnippet.includes(token)) {
        score += 1;
      }
    }

    if (score > 0) {
      scored.push({
        score,
        doc,
        snippet: snippet.slice(0, 500),
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.doc.id.localeCompare(b.doc.id);
  });

  const top = scored.slice(0, limit);
  const citations: MobileWorkspaceCitation[] = top.map(item => ({
    docId: item.doc.id,
    title: item.doc.title || 'Untitled',
    snippet: item.snippet,
  }));

  const contextText = citations
    .map((item, idx) => {
      const body = item.snippet ? `\n${item.snippet}` : '';
      return `[${idx + 1}] ${item.title}${body}`;
    })
    .join('\n\n');

  return { contextText, citations };
}
