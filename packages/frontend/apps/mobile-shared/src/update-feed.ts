export interface MobileUpdateFeed {
  schema: 1;
  platform: 'android' | 'ios';
  channel: 'preview' | 'stable';
  appId: string;
  native: { build: number; version: string; url: string };
  live?: {
    nativeBuild: number;
    sequence: number;
    url: string;
    checksum: string;
    sessionKey: string;
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function httpsURL(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096) return;
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.hash
    )
      return url;
  } catch {
    // Invalid URLs cannot be offered as an update.
  }
  return;
}

function validFeed(value: unknown): value is MobileUpdateFeed {
  if (!record(value) || value.schema !== 1 || !record(value.native))
    return false;
  const { platform, channel, appId, native, live } = value;
  if (
    (platform !== 'android' && platform !== 'ios') ||
    (channel !== 'stable' && channel !== 'preview')
  )
    return false;
  if (channel === 'preview' && platform !== 'android') return false;
  if (appId !== (channel === 'preview' ? 'app.nota.pro.beta' : 'app.nota.pro'))
    return false;
  const url = httpsURL(native.url);
  if (
    !url ||
    !positive(native.build) ||
    native.build > 2100000000 ||
    typeof native.version !== 'string' ||
    !native.version.trim() ||
    native.version.length > 100
  )
    return false;
  if (channel === 'preview' && !url.pathname.endsWith('.apk')) return false;
  if (channel === 'stable') {
    if (
      platform === 'android' &&
      (url.origin !== 'https://play.google.com' ||
        url.pathname !== '/store/apps/details' ||
        url.searchParams.get('id') !== appId)
    )
      return false;
    if (
      platform === 'ios' &&
      (url.origin !== 'https://apps.apple.com' ||
        !/\/id\d+\/?$/.test(url.pathname))
    )
      return false;
  }
  if (live === undefined) return true;
  return (
    record(live) &&
    positive(live.nativeBuild) &&
    live.nativeBuild <= native.build &&
    positive(live.sequence) &&
    Boolean(httpsURL(live.url)) &&
    typeof live.checksum === 'string' &&
    /^[a-f\d]{512,2048}$/i.test(live.checksum) &&
    typeof live.sessionKey === 'string' &&
    live.sessionKey.length <= 1600 &&
    /^[A-Za-z\d+/]{22}==:[A-Za-z\d+/]+={0,2}$/.test(live.sessionKey)
  );
}

function base64(value: string) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

const importedKeyCache = new Map<string, Promise<CryptoKey>>();

function getVerifyKey(publicKey: string): Promise<CryptoKey> {
  let cached = importedKeyCache.get(publicKey);
  if (!cached) {
    cached = crypto.subtle
      .importKey(
        'spki',
        base64(publicKey),
        {
          name: 'RSASSA-PKCS1-v1_5',
          hash: 'SHA-256',
        },
        false,
        ['verify']
      )
      .catch(error => {
        importedKeyCache.delete(publicKey);
        throw error;
      });
    if (importedKeyCache.size >= 8) {
      importedKeyCache.clear();
    }
    importedKeyCache.set(publicKey, cached);
  }
  return cached;
}

/** The detached signature covers the routing metadata as well as the archive tokens. */
export async function verifyMobileUpdateFeed(
  envelope: unknown,
  publicKey: string
): Promise<MobileUpdateFeed> {
  if (
    !record(envelope) ||
    typeof envelope.payload !== 'string' ||
    envelope.payload.length > 65536 ||
    typeof envelope.signature !== 'string' ||
    envelope.signature.length > 2048
  ) {
    throw new Error('Invalid mobile update envelope.');
  }
  const key = await getVerifyKey(publicKey);
  const payload = base64(envelope.payload);
  if (
    !(await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      base64(envelope.signature),
      payload
    ))
  ) {
    throw new Error('The update signature is invalid.');
  }
  const feed: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(payload)
  );
  if (!validFeed(feed)) throw new Error('Unsupported mobile update feed.');
  return feed;
}
