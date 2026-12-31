import { type IDBPDatabase, openDB } from 'idb';

const LOCAL_WEBVIEW_ORIGIN =
  globalThis.location &&
  (globalThis.location.protocol === 'capacitor:' ||
    globalThis.location.hostname === 'localhost')
    ? globalThis.location.origin
    : null;

let tokenDbPromise: Promise<IDBPDatabase> | null = null;
const tokenCache = new Map<string, string | null>();
const pendingTokenReads = new Map<string, Promise<string | null>>();
const tokenChannel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('nota-endpoint-token-cache')
    : null;

if (tokenChannel) {
  tokenChannel.addEventListener('message', event => {
    const data = event.data as
      { endpoint?: string; token?: string | null } | undefined;
    if (data && typeof data.endpoint === 'string') {
      tokenCache.set(data.endpoint, data.token ?? null);
    }
  });
}

function getTokenDb(): Promise<IDBPDatabase> {
  if (!tokenDbPromise) {
    tokenDbPromise = openDB('nota-token', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('tokens')) {
          db.createObjectStore('tokens', { keyPath: 'endpoint' });
        }
      },
      terminated() {
        tokenDbPromise = null;
      },
    }).catch(err => {
      tokenDbPromise = null;
      throw err;
    });
  }
  return tokenDbPromise;
}

function isLocalWebViewOrigin(origin: string): boolean {
  return LOCAL_WEBVIEW_ORIGIN !== null && origin === LOCAL_WEBVIEW_ORIGIN;
}

/**
 * Custom fetch and XMLHttpRequest implementation for native WebView.
 * Included in the entry file of the app and webworker.
 */
export const rawFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const urlString =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (LOCAL_WEBVIEW_ORIGIN) {
    try {
      const origin = new URL(urlString, globalThis.location.origin).origin;
      if (isLocalWebViewOrigin(origin)) {
        return await rawFetch(input, init);
      }
    } catch {
      // Fall through to standard Request handling.
    }
  }

  const request = new Request(input, init);

  if (request.credentials !== 'omit' && !request.headers.has('Authorization')) {
    const origin = new URL(request.url, globalThis.location.origin).origin;
    if (!isLocalWebViewOrigin(origin)) {
      const token = await readEndpointToken(origin);
      if (token) {
        request.headers.set('Authorization', `Bearer ${token}`);
      }
    }
  }

  return rawFetch(request);
};

const rawXMLHttpRequest = globalThis.XMLHttpRequest;
globalThis.XMLHttpRequest = class extends rawXMLHttpRequest {
  private hasAuthorizationHeader = false;
  private requestUrl: string | null = null;

  override open(
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    this.requestUrl = typeof url === 'string' ? url : url.href;
    if (async === undefined) {
      super.open(method, url);
    } else {
      super.open(method, url, async, username, password);
    }
  }

  override setRequestHeader(name: string, value: string): void {
    if (name.toLowerCase() === 'authorization') {
      this.hasAuthorizationHeader = true;
    }
    super.setRequestHeader(name, value);
  }

  override send(body?: Document | XMLHttpRequestBodyInit | null): void {
    if (this.hasAuthorizationHeader) {
      super.send(body);
      return;
    }

    const origin = new URL(
      this.requestUrl || this.responseURL || globalThis.location.origin,
      globalThis.location.origin
    ).origin;

    if (isLocalWebViewOrigin(origin)) {
      super.send(body);
      return;
    }

    readEndpointToken(origin).then(
      token => {
        if (token) {
          this.setRequestHeader('Authorization', `Bearer ${token}`);
        }
        return super.send(body);
      },
      () => {
        throw new Error('Failed to read token');
      }
    );
  }
};

export async function readEndpointToken(
  endpoint: string
): Promise<string | null> {
  if (tokenCache.has(endpoint)) {
    return tokenCache.get(endpoint) ?? null;
  }

  let pending = pendingTokenReads.get(endpoint);
  if (!pending) {
    pending = getTokenDb()
      .then(idb => idb.get('tokens', endpoint))
      .then(record => {
        // A write or broadcast may have superseded this IndexedDB read.
        if (tokenCache.has(endpoint)) return tokenCache.get(endpoint) ?? null;
        const value = record ? (record.token as string) : null;
        tokenCache.set(endpoint, value);
        return value;
      })
      .finally(() => {
        pendingTokenReads.delete(endpoint);
      });
    pendingTokenReads.set(endpoint, pending);
  }
  return pending;
}

export async function writeEndpointToken(endpoint: string, token: string) {
  tokenCache.set(endpoint, token);
  tokenChannel?.postMessage({ endpoint, token });
  const db = await getTokenDb();
  await db.put('tokens', { endpoint, token });
}
