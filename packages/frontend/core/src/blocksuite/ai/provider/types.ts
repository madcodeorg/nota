export enum ContextEmbedStatus {
  failed = 'failed',
  finished = 'finished',
  processing = 'processing',
}

export enum ContextCategories {
  Collection = 'Collection',
  Tag = 'Tag',
}

export type ChatHistoryOrder = 'asc' | 'desc';

export interface StreamObject {
  __typename?: 'StreamObject';
  args: Record<string, any> | null;
  result: Record<string, any> | null;
  textDelta: string | null;
  toolCallId: string | null;
  toolName: string | null;
  type: string;
}

export interface ChatMessage {
  __typename?: 'ChatMessage';
  attachments: string[] | null;
  content: string;
  createdAt: string;
  id: string | null;
  params?: Record<string, any> | null;
  role: string;
  streamObjects: StreamObject[] | null;
}

export type CopilotChatHistoryFragment = {
  __typename?: 'CopilotHistories';
  sessionId: string;
  workspaceId: string;
  docId: string | null;
  parentSessionId: string | null;
  promptName: string;
  model: string;
  optionalModels: string[];
  action: string | null;
  pinned: boolean;
  title: string | null;
  tokens: number;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    __typename?: 'ChatMessage';
    id: string | null;
    role: string;
    content: string;
    attachments: string[] | null;
    createdAt: string;
    streamObjects: Array<{
      __typename?: 'StreamObject';
      type: string;
      textDelta: string | null;
      toolCallId: string | null;
      toolName: string | null;
      args: Record<string, any> | null;
      result: Record<string, any> | null;
    }> | null;
  }>;
};

export interface CopilotHistories {
  __typename?: 'CopilotHistories';
  action: string | null;
  createdAt: string;
  docId: string | null;
  messages: ChatMessage[];
  model: string;
  optionalModels: string[];
  parentSessionId: string | null;
  pinned: boolean;
  promptName: string;
  sessionId: string;
  title: string | null;
  tokens: number;
  updatedAt: string;
  workspaceId: string;
}

export interface CopilotContextDoc {
  __typename?: 'CopilotContextDoc';
  createdAt: number;
  id: string;
  status: ContextEmbedStatus | null;
}

export interface CopilotContextFile {
  __typename?: 'CopilotContextFile';
  blobId: string;
  chunkSize: number;
  createdAt: number;
  error: string | null;
  id: string;
  mimeType: string;
  name: string;
  status: ContextEmbedStatus;
}

export interface CopilotContextCategory {
  __typename?: 'CopilotContextCategory';
  createdAt: number;
  docs: CopilotContextDoc[];
  id: string;
  type: ContextCategories;
}

export interface ContextMatchedDocChunk {
  __typename?: 'ContextMatchedDocChunk';
  chunk: number;
  content: string;
  distance: number | null;
  docId: string;
}

export interface ContextMatchedFileChunk {
  __typename?: 'ContextMatchedFileChunk';
  blobId: string;
  chunk: number;
  content: string;
  distance: number | null;
  fileId: string;
  mimeType: string;
  name: string;
}

export interface AddContextFileInput {
  contextId: string;
}

export interface AddContextDocInput {
  contextId: string;
  docId: string;
}

export interface RemoveContextDocInput {
  contextId: string;
  docId: string;
}

export interface RemoveContextFileInput {
  contextId: string;
  fileId: string;
}

export interface AddContextCategoryInput {
  categoryId: string;
  contextId: string;
  docs?: string[] | null;
  type: ContextCategories;
}

export interface RemoveContextCategoryInput {
  categoryId: string;
  contextId: string;
  type: ContextCategories;
}

export interface CreateChatSessionInput {
  docId?: string | null;
  pinned?: boolean | null;
  promptName: string;
  reuseLatestChat?: boolean | null;
  workspaceId: string;
}

export interface CreateChatMessageInput {
  attachments?: string[] | null;
  blob?: File | null;
  blobs?: File[] | null;
  content?: string | null;
  params?: Record<string, any> | null;
  sessionId: string;
}

export interface UpdateChatSessionInput {
  docId?: string | null;
  pinned?: boolean | null;
  promptName?: string | null;
  sessionId: string;
  title?: string | null;
}

export interface ForkChatSessionInput {
  docId: string;
  latestMessageId?: string | null;
  sessionId: string;
  workspaceId: string;
}

export interface QueryChatHistoriesInput {
  action?: boolean | null;
  fork?: boolean | null;
  limit?: number | null;
  messageOrder?: ChatHistoryOrder | null;
  pinned?: boolean | null;
  sessionId?: string | null;
  sessionOrder?: ChatHistoryOrder | null;
  skip?: number | null;
  withMessages?: boolean | null;
  withPrompt?: boolean | null;
}

export interface QueryChatSessionsInput {
  action?: boolean | null;
  fork?: boolean | null;
  limit?: number | null;
  pinned?: boolean | null;
  skip?: number | null;
}

export interface PaginationInput {
  after?: string | null;
  first?: number | null;
  offset?: number | null;
}
