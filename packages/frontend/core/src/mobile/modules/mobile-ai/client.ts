import { getMobileAIProviderMeta, type MobileAISettings } from './settings';

export interface MobileAIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface MobileAIRequest {
  settings: MobileAISettings;
  apiKey?: string | null;
  messages: MobileAIChatMessage[];
  workspaceContext?: string;
  systemPrompt?: string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  onDelta?: (delta: string) => void;
}

export interface MobileAITranscriptionRequest {
  audioBlob: Blob;
  settings: MobileAISettings;
  apiKey?: string | null;
  model?: string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}

const DEFAULT_SYSTEM_PROMPT =
  'You are Nota AI inside the mobile workspace. Answer clearly and concisely. When workspace excerpts are provided, ground factual claims in them and cite note titles.';

function buildSystemInstruction(
  systemPrompt?: string,
  workspaceContext?: string
): string {
  const base = systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
  if (!workspaceContext?.trim()) {
    return base;
  }
  return `${base}\n\nWorkspace context:\n${workspaceContext.trim()}`;
}

export function getMobileAIEndpointError(baseUrl: string): string | null {
  if (!baseUrl.trim()) {
    return 'Base URL is required for Custom / Local Endpoint.';
  }
  const requiresHttps = BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid;
  const protocols = requiresHttps ? 'https://' : 'http:// or https://';
  let parsed: URL;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return `Custom endpoint URL must be a valid ${protocols} URL.`;
  }
  if (
    parsed.protocol !== 'https:' &&
    (requiresHttps || parsed.protocol !== 'http:')
  ) {
    return `Custom endpoint URL must use ${protocols}.`;
  }
  if (parsed.username || parsed.password) {
    return 'Remove credentials from the URL and use the API key field.';
  }
  return null;
}

function validateProviderConfig(
  settings: MobileAISettings,
  apiKey?: string | null
): { key: string | null; customBaseUrl: string | null } {
  const meta = getMobileAIProviderMeta(settings.provider);
  const trimmedKey = apiKey?.trim() || null;

  if (settings.provider === 'custom') {
    const error = getMobileAIEndpointError(settings.baseUrl);
    if (error) {
      throw new Error(`${error} Configure it in Settings → Nota AI.`);
    }
    return {
      key: trimmedKey,
      customBaseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
    };
  }

  if (!trimmedKey) {
    throw new Error(
      `API key is required for ${meta.label}. Configure it in Settings → Nota AI.`
    );
  }

  return { key: trimmedKey, customBaseUrl: null };
}

async function consumeSseStream(
  response: Response,
  onData: (payload: string) => void
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const flushBlock = (block: string) => {
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.trimEnd();
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const payload = dataLines.join('\n').trim();
    if (!payload || payload === '[DONE]') return;
    onData(payload);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // Either CRLF in an event boundary can straddle two reads.
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) flushBlock(block);
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      flushBlock(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}

function isSseResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.toLowerCase().includes('text/event-stream');
}

export async function runMobileAIChat({
  settings,
  apiKey,
  messages,
  workspaceContext,
  systemPrompt,
  signal,
  fetcher = fetch,
  onDelta,
}: MobileAIRequest): Promise<string> {
  const { key, customBaseUrl } = validateProviderConfig(settings, apiKey);
  const model =
    settings.model.trim() ||
    getMobileAIProviderMeta(settings.provider).defaultModel;
  const fullSystemPrompt = buildSystemInstruction(
    systemPrompt,
    workspaceContext
  );
  const wantsStream = typeof onDelta === 'function';

  if (
    settings.provider === 'openai' ||
    settings.provider === 'openrouter' ||
    settings.provider === 'custom'
  ) {
    const endpoint =
      settings.provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : settings.provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : `${customBaseUrl}/chat/completions`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }

    const response = await fetcher(endpoint, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model,
        ...(wantsStream ? { stream: true } : {}),
        messages: [
          { role: 'system', content: fullSystemPrompt },
          ...messages.map(msg => ({ role: msg.role, content: msg.content })),
        ],
      }),
    });

    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new Error(
        `AI request failed (${response.status}): ${details || response.statusText}`
      );
    }

    if (wantsStream && isSseResponse(response) && response.body) {
      let accumulated = '';
      await consumeSseStream(response, payload => {
        let parsed: {
          error?: { message?: string };
          choices?: Array<{
            delta?: { content?: string };
            text?: string;
          }>;
        };
        try {
          parsed = JSON.parse(payload);
        } catch {
          return;
        }
        if (parsed.error?.message) {
          throw new Error(`AI stream error: ${parsed.error.message}`);
        }
        const delta =
          parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.text;
        if (typeof delta === 'string' && delta.length > 0) {
          accumulated += delta;
          onDelta(delta);
        }
      });
      const trimmed = accumulated.trim();
      if (!trimmed) {
        throw new Error('The AI provider returned an empty response.');
      }
      return trimmed;
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('The AI provider returned an empty response.');
    }
    onDelta?.(content);
    return content;
  }

  if (settings.provider === 'anthropic') {
    const response = await fetcher('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key ?? '',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        ...(wantsStream ? { stream: true } : {}),
        system: fullSystemPrompt,
        messages: messages.map(msg => ({
          role: msg.role,
          content: msg.content,
        })),
      }),
    });

    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new Error(
        `Anthropic request failed (${response.status}): ${details || response.statusText}`
      );
    }

    if (wantsStream && isSseResponse(response) && response.body) {
      let accumulated = '';
      await consumeSseStream(response, payload => {
        let parsed: {
          type?: string;
          error?: { message?: string };
          delta?: { type?: string; text?: string };
        };
        try {
          parsed = JSON.parse(payload);
        } catch {
          return;
        }
        if (parsed.type === 'error' && parsed.error?.message) {
          throw new Error(`Anthropic stream error: ${parsed.error.message}`);
        }
        if (
          parsed.type === 'content_block_delta' &&
          typeof parsed.delta?.text === 'string' &&
          parsed.delta.text.length > 0
        ) {
          accumulated += parsed.delta.text;
          onDelta(parsed.delta.text);
        }
      });
      const trimmed = accumulated.trim();
      if (!trimmed) {
        throw new Error('Anthropic returned an empty response.');
      }
      return trimmed;
    }

    const json = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const content = json.content
      ?.filter(block => block.type === 'text' && typeof block.text === 'string')
      .map(block => block.text)
      .join('\n')
      .trim();
    if (!content) {
      throw new Error('Anthropic returned an empty response.');
    }
    onDelta?.(content);
    return content;
  }

  // Google Gemini
  const geminiEndpoint = wantsStream
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetcher(geminiEndpoint, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key ?? '',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: fullSystemPrompt }],
      },
      contents: messages.map(msg => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      })),
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(
      `Gemini request failed (${response.status}): ${details || response.statusText}`
    );
  }

  if (wantsStream && isSseResponse(response) && response.body) {
    let accumulated = '';
    await consumeSseStream(response, payload => {
      let parsed: {
        error?: { message?: string };
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      if (parsed.error?.message) {
        throw new Error(`Gemini stream error: ${parsed.error.message}`);
      }
      const chunk =
        parsed.candidates?.[0]?.content?.parts
          ?.map(part => part.text ?? '')
          .join('') ?? '';
      if (chunk.length > 0) {
        accumulated += chunk;
        onDelta(chunk);
      }
    });
    const trimmed = accumulated.trim();
    if (!trimmed) {
      throw new Error('Gemini returned an empty response.');
    }
    return trimmed;
  }

  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const content = json.candidates?.[0]?.content?.parts
    ?.map(part => part.text ?? '')
    .join('\n')
    .trim();
  if (!content) {
    throw new Error('Gemini returned an empty response.');
  }
  onDelta?.(content);
  return content;
}

export async function transcribeAudioWithProvider({
  audioBlob,
  settings,
  apiKey,
  model = 'whisper-1',
  signal,
  fetcher = fetch,
}: MobileAITranscriptionRequest): Promise<string> {
  if (settings.provider !== 'openai' && settings.provider !== 'custom') {
    throw new Error(
      'Audio file transcription requires OpenAI or a Custom OpenAI-compatible /audio/transcriptions endpoint in Settings → Nota AI.'
    );
  }

  const { key, customBaseUrl } = validateProviderConfig(settings, apiKey);
  const endpoint =
    settings.provider === 'openai'
      ? 'https://api.openai.com/v1/audio/transcriptions'
      : `${customBaseUrl}/audio/transcriptions`;

  const formData = new FormData();
  const ext = audioBlob.type.includes('mp4') ? 'm4a' : 'webm';
  formData.append('file', audioBlob, `recording.${ext}`);
  formData.append('model', model);

  const headers: Record<string, string> = {};
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }

  const response = await fetcher(endpoint, {
    method: 'POST',
    headers,
    body: formData,
    signal,
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(
      `Transcription request failed (${response.status}): ${details || response.statusText}`
    );
  }

  const json = (await response.json()) as { text?: string };
  const text = json.text?.trim();
  if (!text) {
    throw new Error('Transcription returned empty text.');
  }
  return text;
}
