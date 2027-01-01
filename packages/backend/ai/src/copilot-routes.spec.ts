import express from 'express';
import multer from 'multer';
import { afterEach, describe, expect, test } from 'vitest';

import type { AiBackendConfig } from './config';
import { registerCopilotRoutes } from './copilot-routes';
import type { AiModelRouter } from './providers';
import { CopilotStore } from './store';

let activeServer: ReturnType<express.Express['listen']> | null = null;

async function startRouteServer(store: CopilotStore) {
  const app = express();
  app.use(express.json());
  registerCopilotRoutes({
    app,
    config: {} as AiBackendConfig,
    models: {} as AiModelRouter,
    store,
    upload: multer(),
  });
  const server = app.listen(0, '127.0.0.1');
  activeServer = server;
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  if (!activeServer) return;
  const server = activeServer;
  activeServer = null;
  await new Promise<void>((resolve, reject) => {
    server.close(error => (error ? reject(error) : resolve()));
  });
});

function jsonRequest(
  url: string,
  body: unknown,
  method: 'POST' | 'DELETE' = 'POST'
) {
  const init: RequestInit = {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method,
  };
  return fetch(url, init);
}

describe('save chat to a canvas', () => {
  test('forks through the selected message and loads under the destination document', async () => {
    const store = new CopilotStore('test-model');
    const workspaceId = 'workspace';
    const sessionId = store.createSession({
      workspaceId,
      docId: 'source',
      promptName: 'Chat',
    });
    store.createMessage({ content: 'Question', sessionId });
    const answer = store.appendAssistantMessage(sessionId, 'Answer');
    store.createMessage({ content: 'Later question', sessionId });
    const base = await startRouteServer(store);
    const url = `${base}/api/ai/sessions/${sessionId}/fork`;
    const options = {
      workspaceId,
      docId: 'destination',
      latestMessageId: answer.id,
    };
    const response = await jsonRequest(url, options);
    const fork = (await response.json()) as { sessionId: string };
    const query = await jsonRequest(`${base}/api/ai/sessions/query`, {
      workspaceId,
      docId: 'destination',
      options: { sessionId: fork.sessionId },
    });
    expect(await query.json()).toMatchObject({
      sessions: [
        {
          parentSessionId: sessionId,
          messages: [
            { content: 'Question' },
            { content: 'Answer', id: answer.id },
          ],
        },
      ],
    });
    expect(store.requireSession(sessionId).messages).toHaveLength(3);
    expect(
      (await jsonRequest(url, { ...options, latestMessageId: 'missing' }))
        .status
    ).toBe(400);
    expect(
      (await jsonRequest(url, { ...options, workspaceId: 'other' })).status
    ).toBe(400);
    expect(store.listSessions(workspaceId).totalCount).toBe(2);
    const all = await jsonRequest(url, {});
    const full = (await all.json()) as { sessionId: string };
    expect(store.requireSession(full.sessionId).messages).toHaveLength(3);
  });
});

describe('saved chat retrieval over typed JSON routes', () => {
  test.each(['top-level', 'options'])(
    'returns the requested session using the %s session ID rather than the latest chat',
    async location => {
      const store = new CopilotStore('test-model');
      const sessionId = store.createSession({
        promptName: 'Chat With Nota AI',
        workspaceId: 'workspace-1',
      });
      store.appendAssistantMessage(sessionId, 'Your saved note proposal.', []);
      store.requireSession(sessionId).updatedAt = new Date(0).toISOString();
      store.createSession({
        promptName: 'Chat With Nota AI',
        workspaceId: 'workspace-1',
      });
      const baseUrl = await startRouteServer(store);

      const response = await fetch(`${baseUrl}/api/ai/sessions/query`, {
        body: JSON.stringify({
          workspaceId: 'workspace-1',
          ...(location === 'top-level'
            ? { sessionId }
            : { options: { sessionId } }),
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });

      expect(response.ok).toBe(true);
      await expect(response.json()).resolves.toMatchObject({
        totalCount: 1,
        sessions: [
          expect.objectContaining({
            sessionId,
            messages: [
              expect.objectContaining({
                content: 'Your saved note proposal.',
              }),
            ],
          }),
        ],
      });
    }
  );

  test.each(['missing-session', 'other-workspace'])(
    'does not substitute a different chat for a %s request',
    async target => {
      const store = new CopilotStore('test-model');
      const sessionId = store.createSession({
        promptName: 'Chat With Nota AI',
        workspaceId: 'workspace-1',
      });
      const baseUrl = await startRouteServer(store);

      const response = await fetch(`${baseUrl}/api/ai/sessions/query`, {
        body: JSON.stringify({
          sessionId:
            target === 'missing-session' ? 'missing-session' : sessionId,
          workspaceId:
            target === 'other-workspace' ? 'workspace-2' : 'workspace-1',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });

      expect(response.ok).toBe(true);
      await expect(response.json()).resolves.toMatchObject({
        sessions: [],
        totalCount: 0,
      });
    }
  );
});

describe('local chat context', () => {
  async function setup() {
    const store = new CopilotStore('test-model');
    const workspaceId = 'workspace';
    const sessionId = store.createSession({ workspaceId, promptName: 'Chat' });
    const contextId = store.createContext(workspaceId, sessionId);
    const base = (await startRouteServer(store)) + '/api/ai/contexts';
    const scope = { contextId, sessionId, workspaceId };
    const list = async () => (await jsonRequest(base + '/list', scope)).json();
    const upload = async (
      name: string,
      content: string,
      type = 'text/plain'
    ) => {
      const data = new FormData();
      data.append('payload', JSON.stringify({ contextId }));
      data.append('file', new Blob([content], { type }), name);
      return fetch(base + '/files', { method: 'POST', body: data });
    };
    return { base, scope, list, upload };
  }

  test('preserves document and category IDs, scopes the list and removes references', async () => {
    const { base, scope, list } = await setup();
    const doc = { ...scope, docId: 'note' };
    const category = {
      ...scope,
      type: 'Tag',
      categoryId: 'tag',
      docs: ['note', 'other'],
    };
    for (let i = 0; i < 2; i++) {
      const response = await jsonRequest(base + '/docs', doc);
      expect(await response.json()).toMatchObject({
        id: 'note',
        status: 'finished',
      });
    }
    await jsonRequest(base + '/categories', category);
    expect(await list()).toMatchObject({
      contexts: [
        {
          docs: [{ id: 'note', status: 'finished' }],
          tags: [{ id: 'tag', docs: [{ id: 'note' }, { id: 'other' }] }],
        },
      ],
    });
    expect(
      await (
        await jsonRequest(base + '/list', { ...scope, contextId: 'unrelated' })
      ).json()
    ).toEqual({ contexts: [] });
    await jsonRequest(base + '/docs', doc, 'DELETE');
    await jsonRequest(base + '/categories', category, 'DELETE');
    expect(await list()).toMatchObject({ contexts: [{ docs: [], tags: [] }] });
  });

  test('retains uploaded text, matches a later passage, and stops returning a removed file', async () => {
    const { base, scope, list, upload } = await setup();
    const response = await upload(
      'notes.txt',
      'background '.repeat(1200) + 'The launch is March 17.'
    );
    const info = (await response.json()) as { id: string; blobId: string };
    expect(info).toMatchObject({
      name: 'notes.txt',
      status: 'finished',
      blobId: expect.any(String),
    });
    expect(info).not.toHaveProperty('text');
    expect(await list()).toMatchObject({ contexts: [{ files: [info] }] });
    const match = {
      workspaceId: scope.workspaceId,
      sessionId: scope.sessionId,
      fileIds: [info.id],
      content: 'launch',
    };
    const other = await upload('second.txt', 'unselected text');
    expect(other.ok).toBe(true);
    expect(
      (await jsonRequest(base + '/match', { ...match, workspaceId: 'other' }))
        .status
    ).toBe(400);
    expect(
      await (await jsonRequest(base + '/match', match)).json()
    ).toMatchObject({
      files: [
        {
          fileId: info.id,
          blobId: info.blobId,
          content: expect.stringContaining('March 17'),
        },
      ],
    });
    await jsonRequest(base + '/files', { ...scope, fileId: info.id }, 'DELETE');
    expect(
      await (await jsonRequest(base + '/match', match)).json()
    ).toMatchObject({ files: [] });
  });

  test('returns a JSON error for unexpected multipart file fields', async () => {
    const { base, scope, list } = await setup();
    const body = new FormData();
    body.append('payload', JSON.stringify(scope));
    body.append('unexpected', new Blob(['text']), 'notes.txt');
    const res = await fetch(base + '/files', { method: 'POST', body });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'BAD_REQUEST' });
    expect(await list()).toMatchObject({ contexts: [{ files: [] }] });
  });

  test('handles multiple uploads and rejects unreadable content without creating phantom files', async () => {
    const { base, scope, upload, list } = await setup();
    const responses = await Promise.all([
      upload('data.csv', 'id,name\n1,Alex', 'text/csv'),
      upload('more.txt', 'Another note'),
    ]);
    expect(responses.every(response => response.ok)).toBe(true);
    expect((await upload('empty.txt', '  ')).status).toBe(400);
    expect(
      (await upload('data.bin', 'binary', 'application/octet-stream')).status
    ).toBe(400);
    const { contexts } = (await list()) as { contexts: { files: unknown[] }[] };
    expect(contexts[0].files).toHaveLength(2);
    const result = await jsonRequest(base + '/match', {
      ...scope,
      content: 'Names',
    });
    expect(await result.json()).toMatchObject({
      files: expect.arrayContaining([
        expect.objectContaining({ content: 'id,name\n1,Alex' }),
        expect.objectContaining({ content: 'Another note' }),
      ]),
    });
  });

  test('extracts actual text from a PDF', async () => {
    const { base, scope, upload } = await setup();
    const stream = 'BT /F1 12 Tf 10 40 Td (Project Orchid) Tj ET';
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((object, index) => {
      const offset = pdf.length;
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
      return String(offset).padStart(10, '0') + ' 00000 n \n';
    });
    pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
    const response = await upload('project.pdf', pdf, 'application/pdf');
    expect(await response.json()).toMatchObject({
      status: 'finished',
      name: 'project.pdf',
    });
    const result = await jsonRequest(base + '/match', {
      ...scope,
      content: 'Project',
    });
    expect(await result.json()).toMatchObject({
      files: [{ content: expect.stringContaining('Project Orchid') }],
    });
  });
});
