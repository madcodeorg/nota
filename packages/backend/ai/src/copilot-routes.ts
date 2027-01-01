import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import {
  documentRef,
  fileMetadata,
  matchFiles,
  readContextFile,
} from './chat-context';
import type { AiBackendConfig } from './config';
import { getLocalModelHealth } from './meetings';
import type { AiModelRouter } from './providers';
import type { CopilotStore } from './store';

export interface CopilotRoutesContext {
  app: Express;
  config: AiBackendConfig;
  models: AiModelRouter;
  onSessionCreated?: () => void;
  store: CopilotStore;
  upload: multer.Multer;
}

const createSessionSchema = z.object({
  docId: z.string().nullable().optional(),
  pinned: z.boolean().nullable().optional(),
  promptName: z.string().min(1),
  reuseLatestChat: z.boolean().nullable().optional(),
  workspaceId: z.string().min(1),
});

const updateSessionSchema = z.object({
  docId: z.string().nullable().optional(),
  pinned: z.boolean().nullable().optional(),
  promptName: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
});

const forkSessionSchema = z.object({
  docId: z.string().min(1).optional(),
  latestMessageId: z.string().min(1).nullable().optional(),
  workspaceId: z.string().min(1).optional(),
});

const createMessageSchema = z.object({
  attachments: z.array(z.string()).nullable().optional(),
  content: z.string().nullable().optional(),
  params: z.record(z.string(), z.unknown()).nullable().optional(),
});

const cleanupSessionsSchema = z.object({
  docId: z.string().nullable().optional(),
  sessionIds: z.array(z.string()),
  workspaceId: z.string().min(1),
});

const querySessionsSchema = z.object({
  docId: z.string().nullable().optional(),
  limit: z.number().int().nonnegative().optional(),
  offset: z.number().int().nonnegative().optional(),
  options: z
    .object({
      action: z.boolean().nullable().optional(),
      fork: z.boolean().nullable().optional(),
      limit: z.number().int().nonnegative().nullable().optional(),
      pinned: z.boolean().nullable().optional(),
      sessionId: z.string().nullable().optional(),
      skip: z.number().int().nonnegative().nullable().optional(),
    })
    .optional(),
  sessionId: z.string().nullable().optional(),
  workspaceId: z.string().optional(),
});

const contextScopeSchema = z.object({
  contextId: z.string().optional(),
  sessionId: z.string().min(1),
  workspaceId: z.string().min(1),
});

const contextInput = z.object({ contextId: z.string().min(1) });
const docInput = contextInput.extend({ docId: z.string().min(1) });
const categoryInput = contextInput.extend({
  categoryId: z.string().min(1),
  type: z.enum(['Tag', 'Collection']),
  docs: z.array(z.string().min(1)).nullish(),
});
const fileInput = contextInput.extend({ fileId: z.string().min(1) });
const matchInput = z.object({
  contextId: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  fileIds: z.array(z.string().min(1)).optional(),
  content: z.string(),
  workspaceId: z.string().min(1),
  limit: z.number().int().nonnegative().optional(),
});

function removeById(items: { id: string }[], id: string) {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) return false;
  items.splice(index, 1);
  return true;
}

function sendError(res: Response, error: unknown, fallbackStatus = 400) {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      error: error.issues.map(issue => issue.message).join('; '),
      name: 'VALIDATION_ERROR',
    });
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  res.status(fallbackStatus).json({
    code: 'BAD_REQUEST',
    error: message,
    name: 'BAD_REQUEST',
  });
}

function parseJsonOrMultipartPayload(req: Request): unknown {
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body.payload === 'string') {
    return JSON.parse(body.payload) as unknown;
  }
  return body ?? {};
}

function uploadedAttachmentDataUrls(req: Request) {
  const files = Array.isArray(req.files)
    ? (req.files as Express.Multer.File[])
    : [];
  return files.map(file => {
    const mediaType = file.mimetype || 'application/octet-stream';
    return `data:${mediaType};base64,${file.buffer.toString('base64')}`;
  });
}

export function registerCopilotRoutes({
  app,
  config,
  models,
  onSessionCreated,
  store,
  upload,
}: CopilotRoutesContext) {
  app.get('/api/ai/models', async (_req, res) => {
    try {
      const localModelHealth = await getLocalModelHealth(config);
      const catalog = await models.modelsWithDiscovery(localModelHealth.models);
      res.json({
        defaultModel: catalog.defaultModel,
        localModels: localModelHealth.models,
        optionalModels: catalog.optionalModels,
      });
    } catch (error) {
      sendError(res, error, 500);
    }
  });

  app.post('/api/ai/sessions', (req, res) => {
    try {
      const input = createSessionSchema.parse(req.body);
      onSessionCreated?.();
      const sessionId = store.createSession(input);
      res.json({ sessionId });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/sessions/with-history', (req, res) => {
    try {
      const input = createSessionSchema.parse(req.body);
      onSessionCreated?.();
      const session = store.createSessionWithHistory(input);
      res.json({ session });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/sessions/query', (req, res) => {
    try {
      const input = querySessionsSchema.parse(req.body ?? {});
      const workspaceId = input.workspaceId ?? 'local';
      const docId = input.docId ?? null;
      const sessionId =
        input.sessionId ?? input.options?.sessionId ?? undefined;
      const paginated = store.listSessions(workspaceId, docId, sessionId, {
        ...input.options,
        limit: input.options?.limit ?? input.limit,
        skip: input.options?.skip ?? input.offset,
      });
      res.json({
        pageInfo: paginated.pageInfo,
        sessions: paginated.edges.map(edge => edge.node),
        totalCount: paginated.totalCount,
      });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/sessions/cleanup', (req, res) => {
    try {
      const input = cleanupSessionsSchema.parse(req.body);
      store.cleanupSessions(input);
      res.json({ sessionIds: input.sessionIds });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.patch('/api/ai/sessions/:sessionId', (req, res) => {
    try {
      const input = updateSessionSchema.parse(req.body ?? {});
      store.updateSession({
        pinned: input.pinned,
        sessionId: req.params.sessionId,
        title: input.title,
      });
      res.json({ sessionId: req.params.sessionId });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/sessions/:sessionId/fork', (req, res) => {
    try {
      const input = forkSessionSchema.parse(req.body ?? {});
      const sessionId = store.forkSession({
        ...input,
        sessionId: req.params.sessionId,
      });
      res.json({ sessionId });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/sessions/:sessionId/messages', upload.any(), (req, res) => {
    try {
      const input = createMessageSchema.parse(parseJsonOrMultipartPayload(req));
      const uploadedAttachments = uploadedAttachmentDataUrls(req);
      const attachments =
        uploadedAttachments.length > 0
          ? [...(input.attachments ?? []), ...uploadedAttachments]
          : input.attachments;
      const messageId = store.createMessage({
        attachments,
        content: input.content,
        params: input.params,
        sessionId: req.params.sessionId,
      });
      res.json({ messageId });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/contexts', (req, res) => {
    try {
      const input = contextScopeSchema.parse(req.body);
      const contextId = store.createContext(input.workspaceId, input.sessionId);
      res.json({ contextId });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/contexts/list', (req, res) => {
    try {
      const input = contextScopeSchema.parse(req.body);
      const contexts = store.listContexts(input.workspaceId, input.sessionId);
      res.json({
        contexts: contexts
          .filter(context => !input.contextId || input.contextId === context.id)
          .map(({ id, docs, tags, collections, files }) => ({
            id,
            docs,
            tags,
            collections,
            blobs: [],
            files: files.map(fileMetadata),
          })),
      });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/contexts/match', (req, res) => {
    try {
      const input = matchInput.parse(req.body);
      const context = input.sessionId
        ? store.listContexts(input.workspaceId, input.sessionId)[0]
        : input.contextId &&
          store.requireContext(input.contextId, input.workspaceId);
      if (!context || (input.contextId && input.contextId !== context.id))
        throw new Error('Chat context not found.');
      const selected = new Set(input.fileIds);
      const files = input.fileIds
        ? context.files.filter(file => selected.has(file.id))
        : context.files;
      // Note contents come directly from the editor, including unsynced edits.
      res.json({
        docs: [],
        files: matchFiles(files.slice(0, input.limit), input.content),
      });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/contexts/docs', (req, res) => {
    try {
      const { contextId, docId } = docInput.parse(req.body);
      const doc = store.updateContext(contextId, ({ docs }) => {
        const existing = docs.find(item => item.id === docId);
        if (existing) return existing;
        const ref = documentRef(docId);
        docs.push(ref);
        return ref;
      });
      res.json(doc);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.delete('/api/ai/contexts/docs', (req, res) => {
    try {
      const { contextId, docId } = docInput.parse(req.body);
      const removed = store.updateContext(contextId, ({ docs }) =>
        removeById(docs, docId)
      );
      res.json({ removed });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post(
    '/api/ai/contexts/files',
    multer({ limits: { fileSize: 50 * 1024 * 1024 } }).single('file'),
    async (req: Request, res: Response) => {
      const { contextId } = contextInput.parse(
        parseJsonOrMultipartPayload(req)
      );
      if (!req.file) throw new Error('Select a file to attach.');
      store.requireContext(contextId);
      const file = await readContextFile(req.file);
      store.updateContext(contextId, ({ files }) => files.push(file));
      res.json(fileMetadata(file));
    },
    (error: unknown, _req: Request, res: Response, _next: NextFunction) =>
      sendError(res, error)
  );

  app.delete('/api/ai/contexts/files', (req, res) => {
    try {
      const { contextId, fileId } = fileInput.parse(req.body);
      const removed = store.updateContext(contextId, ({ files }) =>
        removeById(files, fileId)
      );
      res.json({ removed });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/ai/contexts/categories', (req, res) => {
    try {
      const { contextId, categoryId, type, docs } = categoryInput.parse(
        req.body
      );
      const category = {
        id: categoryId,
        type,
        createdAt: Date.now(),
        docs: [...new Set(docs)].map(documentRef),
      };
      store.updateContext(contextId, context => {
        const items = type === 'Tag' ? context.tags : context.collections;
        removeById(items, categoryId);
        items.push(category);
      });
      res.json(category);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.delete('/api/ai/contexts/categories', (req, res) => {
    try {
      const { contextId, categoryId, type } = categoryInput.parse(req.body);
      const removed = store.updateContext(contextId, context =>
        removeById(
          type === 'Tag' ? context.tags : context.collections,
          categoryId
        )
      );
      res.json({ removed });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/ai/workspaces/:workspaceId/embedding-status', (_req, res) => {
    res.json({ embedded: 0, total: 0 });
  });

  app.post('/api/ai/docs/apply-updates', (_req, res) => {
    res.json({ applied: true, markdown: '' });
  });
}
