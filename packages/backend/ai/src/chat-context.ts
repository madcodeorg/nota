import { randomUUID } from 'node:crypto';

import { z } from 'zod';

export function documentRef(id: string) {
  return { id, createdAt: Date.now(), status: 'finished' as const };
}

const doc = z.object({
  id: z.string(),
  createdAt: z.number(),
  status: z.literal('finished'),
});
const category = z.object({
  id: z.string(),
  type: z.enum(['Tag', 'Collection']),
  createdAt: z.number(),
  docs: z.array(doc),
});
const file = doc.extend({
  name: z.string(),
  blobId: z.string(),
  mimeType: z.string(),
  text: z.string(),
  error: z.null(),
  chunkSize: z.number(),
});

// Older local sessions only stored the context ID and workspace.
export const chatContextSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  docs: z.array(doc).default([]),
  files: z.array(file).default([]),
  tags: z.array(category).default([]),
  collections: z.array(category).default([]),
});

export type ChatContext = z.infer<typeof chatContextSchema>;

export function fileMetadata({ text: _text, ...meta }: z.infer<typeof file>) {
  return meta;
}

const MAX_TEXT = 2_000_000;
const CHUNK_SIZE = 2000;

function checkSize(length: number) {
  if (length > MAX_TEXT) {
    throw new Error('This file has too much text. Attach a smaller excerpt.');
  }
}

async function readPdf(buffer: Buffer) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  try {
    const pages: string[] = [];
    let length = 0;
    for (let page = 1; page <= pdf.numPages; page++) {
      const { text } = await extractText(pdf, {
        pages: [page],
        mergePages: true,
      });
      length += text.length + 1;
      checkSize(length);
      pages.push(text);
    }
    return pages.join('\n');
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function readContextFile(upload: Express.Multer.File) {
  const name = upload.originalname;
  let text: string;
  let mimeType: string;
  if (/\.pdf$/i.test(name) || upload.mimetype === 'application/pdf') {
    mimeType = 'application/pdf';
    text = await readPdf(upload.buffer);
  } else if (
    /\.(?:txt|csv|md)$/i.test(name) ||
    /^text\/(?:plain|csv|markdown)$/.test(upload.mimetype)
  ) {
    mimeType = /\.csv$/i.test(name) ? 'text/csv' : 'text/plain';
    text = new TextDecoder('utf-8', { fatal: true }).decode(upload.buffer);
    checkSize(text.length);
    if (text.includes('\0')) throw new Error('This file contains binary data.');
  } else {
    throw new Error('Attach a PDF, TXT, Markdown or CSV file.');
  }
  if (!text.trim()) throw new Error('No readable text was found in this file.');
  return {
    ...documentRef(randomUUID()),
    blobId: randomUUID(),
    error: null,
    name,
    mimeType,
    text,
    chunkSize: CHUNK_SIZE,
  };
}

// Keep short files intact. For long ones, include the passage with the most
// query terms, sharing the prompt budget across the selected files.
export function matchFiles(files: ChatContext['files'], query: string) {
  const terms = new Set(
    query
      .toLowerCase()
      .match(/[\p{L}\p{N}]{2,}/gu)
      ?.slice(0, 64)
  );
  const budget = Math.max(1, Math.floor(10000 / files.length));
  return files.map(({ id, blobId, name, mimeType, text }) => {
    let offset = 0;
    let best = 0;
    if (text.length > budget && terms.size) {
      const step = Math.min(CHUNK_SIZE, budget);
      for (let start = 0; start < text.length; start += step) {
        const section = text.slice(start, start + step).toLowerCase();
        let score = 0;
        for (const term of terms) if (section.includes(term)) score++;
        if (score > best) {
          best = score;
          offset = Math.min(start, text.length - budget);
        }
      }
    }
    return {
      blobId,
      fileId: id,
      name,
      mimeType,
      distance: null,
      chunk: Math.floor(offset / CHUNK_SIZE),
      content: text.slice(offset, offset + budget),
    };
  });
}
