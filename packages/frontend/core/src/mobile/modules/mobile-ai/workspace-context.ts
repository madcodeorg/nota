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
