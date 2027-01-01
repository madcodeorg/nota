export interface SourceTitleResolver {
  getDocMeta: (docId: string) => unknown;
  getTitle: (docId: string) => string;
}

const SOURCE_MARKER = /[ \t]*\[source:\s*([^\]\n]+)\]/gi;
// Local models sometimes emit an italic source line instead of brackets.
const SOURCE_LINE =
  /^[ \t]*(\*{0,2})source:[ \t]+(nota:\/\/[\w-]+\/[\w-]+(?:#[\w:.-]+)?)\1[ \t]*$/gim;

/** Extracts the Nota doc id from refs like `nota://ws/doc#line:1-4` or `doc#block`. */
export function docIdFromSourceRef(ref: string): string | undefined {
  const value = ref.trim().replace(/^nota:\/\/[^/]+\//, '');
  const docId = value.split('#')[0]?.trim();
  return docId || undefined;
}

/**
 * The backend and models cite sources as `[source: <internal ref>]`. Those
 * refs are ids, so show the note title instead, and drop the marker when the
 * title is already on the same line (for example in the Sources list).
 */
export function formatSourceCitations(
  text: string,
  resolver?: SourceTitleResolver | null
): string {
  if (!/source:/i.test(text)) return text;
  text = text.replace(SOURCE_LINE, '[source: $2]');
  return text.replace(SOURCE_MARKER, (_match, refs: string, offset: number) => {
    const lineStart = text.lastIndexOf('\n', offset) + 1;
    // A string, not a list: `includes` is a substring check.
    // oxlint-disable-next-line unicorn/prefer-set-has
    const lineBefore = text.slice(lineStart, offset);
    const titles = Array.from(
      new Set(
        refs
          .split(/[,;]\s*/)
          .map(ref => docIdFromSourceRef(ref))
          .map(docId =>
            docId && resolver?.getDocMeta(docId)
              ? resolver.getTitle(docId)?.trim()
              : undefined
          )
          .filter(
            (title): title is string => !!title && !lineBefore.includes(title)
          )
      )
    );
    if (!titles.length) return '';
    return `${lineBefore ? ' ' : ''}(${titles.join(', ')})`;
  });
}
