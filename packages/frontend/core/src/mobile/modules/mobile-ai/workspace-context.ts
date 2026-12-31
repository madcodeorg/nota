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

function searchText(value: string) {
  return value.normalize().toLowerCase();
}

function tokenize(value: string): string[] {
  const words =
    searchText(value).match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  // Keep single-character words recognized by the local CJK indexer.
  return words.filter(
    word =>
      word.length >= 2 ||
      /[\p{sc=Han}\p{scx=Hira}\p{scx=Kana}\p{sc=Hang}]/u.test(word)
  );
}

const EXCERPT_LENGTH = 500;
const DEFAULT_CITATION_LIMIT = 5;

interface BodyMatch {
  bodyScore: number;
  snippet: string;
}

function matchCount(text: string, tokens: string[]) {
  const normalized = searchText(text);
  return tokens.reduce(
    (score, token) => score + Number(normalized.includes(token)),
    0
  );
}

function matchBody(text: string, tokens: string[]): BodyMatch {
  // Terms in different passages still contribute to the note's rank.
  const bodyScore = matchCount(text, tokens);
  if (!bodyScore || text.length <= EXCERPT_LENGTH) {
    return { bodyScore, snippet: text.slice(0, EXCERPT_LENGTH).trim() };
  }

  // Overlap passages so a term across a cut is still visible in the next one.
  let bestStart = 0;
  let bestScore = 0;
  for (let start = 0; start < text.length; start += EXCERPT_LENGTH / 2) {
    const end = start + EXCERPT_LENGTH;
    const score = matchCount(text.slice(start, end), tokens);
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
    if (score === bodyScore || end >= text.length) break;
  }
  return {
    bodyScore,
    snippet: text.slice(bestStart, bestStart + EXCERPT_LENGTH).trim(),
  };
}

function noteText(doc: YDoc) {
  const parts: string[] = [];
  for (const block of doc.getMap<YMap<unknown>>('blocks').values()) {
    const flavour = block.get('sys:flavour');
    if (
      flavour !== 'affine:paragraph' &&
      flavour !== 'affine:list' &&
      flavour !== 'affine:code'
    )
      continue;
    const text = block.get('prop:text')?.toString();
    if (text) parts.push(text);
  }
  return parts.join(' ');
}

async function readNoteText(
  workspace: Workspace,
  id: string,
  signal: AbortSignal
) {
  const live = workspace.docCollection.getDoc(id);
  if (live?.ready) {
    await workspace.engine.doc.waitForDocLoaded(id, signal);
    return noteText(live.spaceDoc);
  }

  // Unopened docs have an empty frontend Y.Doc. Read their saved state without
  // attaching an editor store or connecting every note to the live workspace.
  const record = await workspace.engine.doc.storage.getDoc(id);
  if (!record || signal.aborted) return '';
  const doc = new YDoc({ guid: id });
  try {
    applyUpdate(doc, record.bin);
    return noteText(doc);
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
      const name = searchText(title || 'Untitled');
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
  const matches = new Map<string, BodyMatch>();
  const owned = isUserOwnedWorkspaceFlavour(workspace.flavour);
  const tokens = tokenize(query);
  if (!tokens.length) return { contextText: '', citations: [] };
  const notes = await matchingNotes(
    workspace,
    metas.filter(meta => !meta.trash),
    [...new Set(tokens)],
    signal
  );

  for (let i = 0; i < notes.length; i += READ_BATCH_SIZE) {
    if (signal.aborted) break;
    await Promise.all(
      notes.slice(i, i + READ_BATCH_SIZE).map(async ({ id }) => {
        try {
          if (!owned && !(await guard?.can('Doc_Read', id))) return;
          if (signal.aborted) return;
          const text = await readNoteText(workspace, id, signal);
          if (!signal.aborted) matches.set(id, matchBody(text, tokens));
        } catch {
          // Skip unavailable notes and failed access checks independently.
        }
      })
    );
  }

  // A note can be renamed, removed or trashed while other notes are loading.
  if (signal.aborted) return { contextText: '', citations: [] };
  const candidates: Array<MobileWorkspaceDocCandidate & BodyMatch> = [];
  for (const [id, match] of matches) {
    const meta = workspace.docCollection.meta.getDocMeta(id);
    if (meta && !meta.trash)
      candidates.push({ id, title: meta.title, ...match });
  }
  return rankWorkspaceContext(tokens, candidates, DEFAULT_CITATION_LIMIT);
}

export function buildMobileWorkspaceContext(
  query: string,
  docs: MobileWorkspaceDocCandidate[],
  limit = DEFAULT_CITATION_LIMIT
): MobileWorkspaceContextResult {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 || docs.length === 0 || limit <= 0) {
    return { contextText: '', citations: [] };
  }
  return rankWorkspaceContext(
    queryTokens,
    docs.map(doc => ({ ...doc, ...matchBody(doc.snippet || '', queryTokens) })),
    limit
  );
}

function rankWorkspaceContext(
  queryTokens: string[],
  docs: Array<MobileWorkspaceDocCandidate & BodyMatch>,
  limit: number
): MobileWorkspaceContextResult {
  const scored: Array<{
    score: number;
    doc: MobileWorkspaceDocCandidate & BodyMatch;
  }> = [];

  for (const doc of docs) {
    const title = (doc.title || 'Untitled').trim();
    const score = 3 * matchCount(title, queryTokens) + doc.bodyScore;

    if (score > 0) {
      scored.push({ score, doc });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.doc.id.localeCompare(b.doc.id);
  });

  const citations = scored.slice(0, limit).map(({ doc }) => ({
    docId: doc.id,
    title: doc.title || 'Untitled',
    snippet: doc.snippet,
  }));

  const contextText = citations
    .map((item, idx) => {
      const body = item.snippet ? `\n${item.snippet}` : '';
      return `[${idx + 1}] ${item.title}${body}`;
    })
    .join('\n\n');

  return { contextText, citations };
}
