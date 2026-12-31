const KEY_BYTES = 32;
const IV_BYTES = 12;
const SALT_BYTES = 16;
const FRAME_ID_BYTES = 16;
const GCM_TAG_BYTES = 16;
const BLOB_HEADER_FIXED_BYTES = 4 + 1 + FRAME_ID_BYTES + 4 + 4; // 29 bytes

export const E2EE_VERSION = 1;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 2_000_000;
export const DEFAULT_BLOB_CHUNK_SIZE = 4 * 1024 * 1024;

const BLOB_MAGIC = new Uint8Array([0x4e, 0x45, 0x42, 0x31]); // "NEB1"
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RECOVERY_CHECKSUM_BYTES = 3; // 32 + 3 = 35 bytes = 280 bits = exact 56 Base32 chars

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface PassphraseKeyEnvelope {
  version: 1;
  kind: 'passphrase';
  kdf: {
    alg: 'pbkdf2-sha256';
    iterations: number;
    saltBase64: string;
  };
  ivBase64: string;
  ciphertextBase64: string;
}

export interface RecoveryKeyEnvelope {
  version: 1;
  kind: 'recovery';
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
}

export interface WrappedWorkspaceKey {
  version: 1;
  keyVersion: number;
  ivBase64: string;
  ciphertextBase64: string;
}

export interface EncryptedBlobMetadata {
  mime: string;
}

export interface DecryptedBlob {
  data: Uint8Array;
  mime: string;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function utf8(value: string): ArrayBuffer {
  return toArrayBuffer(textEncoder.encode(value));
}

function assertKeyBytes(key: Uint8Array, label: string): void {
  if (key.byteLength !== KEY_BYTES) {
    throw new Error(`${label} must be ${KEY_BYTES} bytes.`);
  }
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function base64UrlToBytes(value: string): Uint8Array {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  return base64ToBytes(padded);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateMasterKey(): Uint8Array {
  return randomBytes(KEY_BYTES);
}

export function generateWorkspaceKey(): Uint8Array {
  return randomBytes(KEY_BYTES);
}

export function generateRecoveryKey(): Uint8Array {
  return randomBytes(KEY_BYTES);
}

async function importAesKey(
  rawKey: Uint8Array,
  usages: KeyUsage[] = ['encrypt', 'decrypt']
): Promise<CryptoKey> {
  assertKeyBytes(rawKey, 'AES-256 key');
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawKey),
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

async function deriveHkdfAesKey(
  ikm: Uint8Array,
  salt: string | Uint8Array,
  info: string
): Promise<CryptoKey> {
  assertKeyBytes(ikm, 'HKDF input key');
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(ikm),
    'HKDF',
    false,
    ['deriveKey']
  );
  const saltBuf = typeof salt === 'string' ? utf8(salt) : toArrayBuffer(salt);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBuf,
      info: utf8(info),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveHkdfHmacKey(
  ikm: Uint8Array,
  salt: string | Uint8Array,
  info: string
): Promise<CryptoKey> {
  assertKeyBytes(ikm, 'HKDF input key');
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(ikm),
    'HKDF',
    false,
    ['deriveKey']
  );
  const saltBuf = typeof salt === 'string' ? utf8(salt) : toArrayBuffer(salt);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBuf,
      info: utf8(info),
    },
    baseKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign']
  );
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  if (!passphrase) {
    throw new Error('Passphrase must not be empty.');
  }
  if (salt.byteLength !== SALT_BYTES) {
    throw new Error(`PBKDF2 salt must be ${SALT_BYTES} bytes.`);
  }
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `PBKDF2 iterations must be between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}.`
    );
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    utf8(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      iterations,
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function encodeCrockfordBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += CROCKFORD_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += CROCKFORD_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeCrockfordBase32(
  input: string,
  expectedBytes: number
): Uint8Array {
  let bits = 0;
  let value = 0;
  const out = new Uint8Array(expectedBytes);
  let offset = 0;
  for (const ch of input) {
    const idx = CROCKFORD_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Invalid recovery key character: ${ch}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      if (offset >= expectedBytes) {
        throw new Error('Recovery key length is invalid.');
      }
      out[offset++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  if (
    offset !== expectedBytes ||
    (bits > 0 && (value & ((1 << bits) - 1)) !== 0)
  ) {
    throw new Error('Recovery key length is invalid.');
  }
  return out;
}

/**
 * Formats a 256-bit recovery key as `NOTA-XXXX-...` (14 groups of 4 Crockford Base32 chars)
 * with an embedded 24-bit SHA-256 checksum so transcription typos fail locally.
 */
export async function formatRecoveryKey(rawKey: Uint8Array): Promise<string> {
  assertKeyBytes(rawKey, 'Recovery key');
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(rawKey))
  );
  const payload = new Uint8Array(KEY_BYTES + RECOVERY_CHECKSUM_BYTES);
  payload.set(rawKey, 0);
  payload.set(digest.subarray(0, RECOVERY_CHECKSUM_BYTES), KEY_BYTES);
  const encoded = encodeCrockfordBase32(payload);
  const groups = encoded.match(/.{1,4}/g) ?? [];
  return `NOTA-${groups.join('-')}`;
}

export async function parseRecoveryKey(formatted: string): Promise<Uint8Array> {
  const cleaned = formatted
    .trim()
    .toUpperCase()
    .replace(/^NOTA[-\s]*/, '')
    .replace(/[-\s]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  if (cleaned.length !== 56) {
    throw new Error('Recovery key has an unexpected length.');
  }
  const payload = decodeCrockfordBase32(
    cleaned,
    KEY_BYTES + RECOVERY_CHECKSUM_BYTES
  );
  const rawKey = payload.slice(0, KEY_BYTES);
  const checksum = payload.subarray(KEY_BYTES);
  const expected = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(rawKey))
  ).subarray(0, RECOVERY_CHECKSUM_BYTES);
  for (let i = 0; i < RECOVERY_CHECKSUM_BYTES; i++) {
    if (checksum[i] !== expected[i]) {
      throw new Error('Recovery key checksum failed. Check for typos.');
    }
  }
  return rawKey;
}

export async function wrapMasterKeyWithPassphrase(
  masterKey: Uint8Array,
  passphrase: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<PassphraseKeyEnvelope> {
  assertKeyBytes(masterKey, 'Account master key');
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const kek = await derivePassphraseKey(passphrase, salt, iterations);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8('nota:amk-wrap:passphrase:v1'),
      },
      kek,
      toArrayBuffer(masterKey)
    )
  );
  return {
    version: E2EE_VERSION,
    kind: 'passphrase',
    kdf: {
      alg: 'pbkdf2-sha256',
      iterations,
      saltBase64: bytesToBase64(salt),
    },
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(encrypted),
  };
}

export async function unwrapMasterKeyWithPassphrase(
  envelope: PassphraseKeyEnvelope,
  passphrase: string
): Promise<Uint8Array> {
  if (
    envelope.version !== E2EE_VERSION ||
    envelope.kind !== 'passphrase' ||
    envelope.kdf.alg !== 'pbkdf2-sha256'
  ) {
    throw new Error('Unsupported passphrase key envelope.');
  }
  const salt = base64ToBytes(envelope.kdf.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  if (iv.byteLength !== IV_BYTES) {
    throw new Error(`Envelope IV must be ${IV_BYTES} bytes.`);
  }
  if (ciphertext.byteLength < KEY_BYTES + GCM_TAG_BYTES) {
    throw new Error('Envelope ciphertext is truncated.');
  }
  const kek = await derivePassphraseKey(
    passphrase,
    salt,
    envelope.kdf.iterations
  );
  const decrypted = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8('nota:amk-wrap:passphrase:v1'),
      },
      kek,
      toArrayBuffer(ciphertext)
    )
  );
  assertKeyBytes(decrypted, 'Account master key');
  return decrypted;
}

export async function wrapMasterKeyWithRecoveryKey(
  masterKey: Uint8Array,
  recoveryKey: Uint8Array
): Promise<RecoveryKeyEnvelope> {
  assertKeyBytes(masterKey, 'Account master key');
  assertKeyBytes(recoveryKey, 'Recovery key');
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const kek = await deriveHkdfAesKey(
    recoveryKey,
    salt,
    'nota:amk-kek:recovery:v1'
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8('nota:amk-wrap:recovery:v1'),
      },
      kek,
      toArrayBuffer(masterKey)
    )
  );
  return {
    version: E2EE_VERSION,
    kind: 'recovery',
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(encrypted),
  };
}

export async function unwrapMasterKeyWithRecoveryKey(
  envelope: RecoveryKeyEnvelope,
  recoveryKey: Uint8Array
): Promise<Uint8Array> {
  if (envelope.version !== E2EE_VERSION || envelope.kind !== 'recovery') {
    throw new Error('Unsupported recovery key envelope.');
  }
  assertKeyBytes(recoveryKey, 'Recovery key');
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  if (salt.byteLength !== SALT_BYTES) {
    throw new Error(`Recovery envelope salt must be ${SALT_BYTES} bytes.`);
  }
  if (iv.byteLength !== IV_BYTES) {
    throw new Error(`Recovery envelope IV must be ${IV_BYTES} bytes.`);
  }
  if (ciphertext.byteLength < KEY_BYTES + GCM_TAG_BYTES) {
    throw new Error('Recovery envelope ciphertext is truncated.');
  }
  const kek = await deriveHkdfAesKey(
    recoveryKey,
    salt,
    'nota:amk-kek:recovery:v1'
  );
  const decrypted = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8('nota:amk-wrap:recovery:v1'),
      },
      kek,
      toArrayBuffer(ciphertext)
    )
  );
  assertKeyBytes(decrypted, 'Account master key');
  return decrypted;
}

export async function wrapWorkspaceKey(
  workspaceKey: Uint8Array,
  masterKey: Uint8Array,
  context: { accountId: string; workspaceId: string; keyVersion?: number }
): Promise<WrappedWorkspaceKey> {
  assertKeyBytes(workspaceKey, 'Workspace key');
  const keyVersion = context.keyVersion ?? 1;
  const iv = randomBytes(IV_BYTES);
  const amk = await importAesKey(masterKey, ['encrypt']);
  const aad = utf8(
    `nota:wk-wrap:v1|${context.accountId}|${context.workspaceId}|${keyVersion}`
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: aad,
      },
      amk,
      toArrayBuffer(workspaceKey)
    )
  );
  return {
    version: E2EE_VERSION,
    keyVersion,
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(encrypted),
  };
}

export async function unwrapWorkspaceKey(
  envelope: WrappedWorkspaceKey,
  masterKey: Uint8Array,
  context: { accountId: string; workspaceId: string }
): Promise<Uint8Array> {
  if (envelope.version !== E2EE_VERSION) {
    throw new Error('Unsupported workspace key envelope version.');
  }
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  if (iv.byteLength !== IV_BYTES) {
    throw new Error(`Workspace key envelope IV must be ${IV_BYTES} bytes.`);
  }
  if (ciphertext.byteLength < KEY_BYTES + GCM_TAG_BYTES) {
    throw new Error('Workspace key envelope ciphertext is truncated.');
  }
  const amk = await importAesKey(masterKey, ['decrypt']);
  const aad = utf8(
    `nota:wk-wrap:v1|${context.accountId}|${context.workspaceId}|${envelope.keyVersion}`
  );
  const decrypted = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: aad,
      },
      amk,
      toArrayBuffer(ciphertext)
    )
  );
  assertKeyBytes(decrypted, 'Workspace key');
  return decrypted;
}

export async function deriveDocKey(
  workspaceKey: Uint8Array,
  workspaceId: string,
  docId: string
): Promise<CryptoKey> {
  return deriveHkdfAesKey(workspaceKey, workspaceId, `nota:doc:v1:${docId}`);
}

export async function deriveDocUpdateId(
  workspaceKey: Uint8Array,
  workspaceId: string,
  docId: string,
  plaintext: Uint8Array
): Promise<string> {
  const macKey = await deriveHkdfHmacKey(
    workspaceKey,
    workspaceId,
    `nota:doc-update-id:v1:${docId}`
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', macKey, toArrayBuffer(plaintext))
  );
  return bytesToHex(mac);
}

export async function deriveBlobKey(
  workspaceKey: Uint8Array,
  workspaceId: string,
  blobId: string
): Promise<CryptoKey> {
  return deriveHkdfAesKey(workspaceKey, workspaceId, `nota:blob:v1:${blobId}`);
}

export async function deriveRemoteBlobId(
  workspaceKey: Uint8Array,
  workspaceId: string,
  blobId: string
): Promise<string> {
  const macKey = await deriveHkdfHmacKey(
    workspaceKey,
    workspaceId,
    'nota:blob-id:v1'
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', macKey, utf8(blobId))
  );
  return bytesToHex(mac);
}

export async function encryptBlobKeyTag(
  workspaceKey: Uint8Array,
  workspaceId: string,
  blobId: string
): Promise<string> {
  const key = await deriveHkdfAesKey(
    workspaceKey,
    workspaceId,
    'nota:blob-key-tag:v1'
  );
  const iv = randomBytes(IV_BYTES);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8(`nota:blob-key-tag:v1|${workspaceId}`),
      },
      key,
      utf8(blobId)
    )
  );
  const frame = new Uint8Array(1 + IV_BYTES + encrypted.byteLength);
  frame[0] = E2EE_VERSION;
  frame.set(iv, 1);
  frame.set(encrypted, 1 + IV_BYTES);
  return bytesToBase64Url(frame);
}

export async function decryptBlobKeyTag(
  workspaceKey: Uint8Array,
  workspaceId: string,
  tag: string
): Promise<string> {
  const frame = base64UrlToBytes(tag);
  if (frame.byteLength < 1 + IV_BYTES + GCM_TAG_BYTES) {
    throw new Error('Encrypted blob key tag is truncated.');
  }
  if (frame[0] !== E2EE_VERSION) {
    throw new Error(`Unsupported blob key tag version: ${frame[0]}`);
  }
  const key = await deriveHkdfAesKey(
    workspaceKey,
    workspaceId,
    'nota:blob-key-tag:v1'
  );
  const iv = frame.subarray(1, 1 + IV_BYTES);
  const ciphertext = frame.subarray(1 + IV_BYTES);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: utf8(`nota:blob-key-tag:v1|${workspaceId}`),
      },
      key,
      toArrayBuffer(ciphertext)
    )
  );
  return textDecoder.decode(plain);
}

/**
 * Encrypts a Yjs document update or snapshot with AES-256-GCM.
 * Wire format: [1B version=1 | 12B IV | ciphertext+16B GCM tag].
 */
export async function encryptDocPayload(
  workspaceKey: Uint8Array,
  workspaceId: string,
  docId: string,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  const docKey = await deriveDocKey(workspaceKey, workspaceId, docId);
  const iv = randomBytes(IV_BYTES);
  const aad = utf8(`nota:doc-frame:v1|${workspaceId}|${docId}`);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: aad,
      },
      docKey,
      toArrayBuffer(plaintext)
    )
  );
  const out = new Uint8Array(1 + IV_BYTES + encrypted.byteLength);
  out[0] = E2EE_VERSION;
  out.set(iv, 1);
  out.set(encrypted, 1 + IV_BYTES);
  return out;
}

export async function decryptDocPayload(
  workspaceKey: Uint8Array,
  workspaceId: string,
  docId: string,
  frame: Uint8Array
): Promise<Uint8Array> {
  if (frame.byteLength < 1 + IV_BYTES + GCM_TAG_BYTES) {
    throw new Error('Encrypted document payload is truncated.');
  }
  if (frame[0] !== E2EE_VERSION) {
    throw new Error(`Unsupported encrypted document version: ${frame[0]}`);
  }
  const docKey = await deriveDocKey(workspaceKey, workspaceId, docId);
  const iv = frame.subarray(1, 1 + IV_BYTES);
  const ciphertext = frame.subarray(1 + IV_BYTES);
  const aad = utf8(`nota:doc-frame:v1|${workspaceId}|${docId}`);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: aad,
    },
    docKey,
    toArrayBuffer(ciphertext)
  );
  return new Uint8Array(decrypted);
}

/** Byte count of the encoded attachment, including its MIME record and chunk framing. */
export function encryptedBlobSize(size: number, mime: string): number {
  const metadata = utf8(JSON.stringify({ mime })).byteLength;
  const chunks = Math.max(1, Math.ceil(size / DEFAULT_BLOB_CHUNK_SIZE));
  const overhead = IV_BYTES + GCM_TAG_BYTES;
  return (
    BLOB_HEADER_FIXED_BYTES +
    metadata +
    overhead +
    size +
    chunks * (4 + overhead)
  );
}

/**
 * Encrypts a binary attachment and its MIME metadata in authenticated chunks.
 * A random 128-bit frameId is embedded in the header and bound into the metadata
 * and every chunk's GCM AAD alongside (workspaceId, blobId, chunkIndex, isFinal),
 * preventing cross-frame chunk mixing, reordering, truncation, and substitution.
 */
export async function encryptBlob(
  workspaceKey: Uint8Array,
  workspaceId: string,
  blobId: string,
  plaintext: Uint8Array,
  metadata: EncryptedBlobMetadata,
  chunkSize = DEFAULT_BLOB_CHUNK_SIZE
): Promise<Uint8Array> {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new Error('Blob chunk size must be a positive integer.');
  }
  const blobKey = await deriveBlobKey(workspaceKey, workspaceId, blobId);
  const frameId = randomBytes(FRAME_ID_BYTES);
  const frameIdHex = bytesToHex(frameId);

  const metaIv = randomBytes(IV_BYTES);
  const metaCipher = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(metaIv),
        additionalData: utf8(
          `nota:blob-meta:v1|${workspaceId}|${blobId}|${frameIdHex}`
        ),
      },
      blobKey,
      utf8(JSON.stringify({ mime: metadata.mime }))
    )
  );
  const metaBlock = new Uint8Array(IV_BYTES + metaCipher.byteLength);
  metaBlock.set(metaIv, 0);
  metaBlock.set(metaCipher, IV_BYTES);

  const chunkCount = Math.max(1, Math.ceil(plaintext.byteLength / chunkSize));
  const encryptedChunks: Uint8Array[] = [];
  let bodyLength = 0;

  for (let index = 0; index < chunkCount; index++) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, plaintext.byteLength);
    const slice = plaintext.subarray(start, end);
    const isFinal = index === chunkCount - 1;
    const iv = randomBytes(IV_BYTES);
    const aad = utf8(
      `nota:blob-chunk:v1|${workspaceId}|${blobId}|${frameIdHex}|${index}|${isFinal ? '1' : '0'}`
    );
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: aad,
        },
        blobKey,
        toArrayBuffer(slice)
      )
    );
    const block = new Uint8Array(4 + IV_BYTES + cipher.byteLength);
    const view = new DataView(block.buffer);
    view.setUint32(0, cipher.byteLength, false);
    block.set(iv, 4);
    block.set(cipher, 4 + IV_BYTES);
    encryptedChunks.push(block);
    bodyLength += block.byteLength;
  }

  const headerLength = BLOB_HEADER_FIXED_BYTES + metaBlock.byteLength;
  const out = new Uint8Array(headerLength + bodyLength);
  out.set(BLOB_MAGIC, 0);
  out[4] = E2EE_VERSION;
  out.set(frameId, 5);
  const view = new DataView(out.buffer);
  view.setUint32(5 + FRAME_ID_BYTES, chunkSize, false);
  view.setUint32(9 + FRAME_ID_BYTES, metaBlock.byteLength, false);
  out.set(metaBlock, BLOB_HEADER_FIXED_BYTES);

  let offset = headerLength;
  for (const block of encryptedChunks) {
    out.set(block, offset);
    offset += block.byteLength;
  }
  return out;
}

export async function decryptBlob(
  workspaceKey: Uint8Array,
  workspaceId: string,
  blobId: string,
  frame: Uint8Array
): Promise<DecryptedBlob> {
  if (frame.byteLength < BLOB_HEADER_FIXED_BYTES) {
    throw new Error('Encrypted blob is truncated.');
  }
  for (let i = 0; i < BLOB_MAGIC.byteLength; i++) {
    if (frame[i] !== BLOB_MAGIC[i]) {
      throw new Error('Invalid encrypted blob header.');
    }
  }
  if (frame[4] !== E2EE_VERSION) {
    throw new Error(`Unsupported encrypted blob version: ${frame[4]}`);
  }
  const frameId = frame.subarray(5, 5 + FRAME_ID_BYTES);
  const frameIdHex = bytesToHex(frameId);
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const chunkSize = view.getUint32(5 + FRAME_ID_BYTES, false);
  const metaLen = view.getUint32(9 + FRAME_ID_BYTES, false);
  if (chunkSize === 0 || metaLen < IV_BYTES + GCM_TAG_BYTES) {
    throw new Error('Encrypted blob header parameters are invalid.');
  }
  if (BLOB_HEADER_FIXED_BYTES + metaLen >= frame.byteLength) {
    throw new Error('Encrypted blob is missing payload chunks.');
  }

  const blobKey = await deriveBlobKey(workspaceKey, workspaceId, blobId);
  const metaIv = frame.subarray(
    BLOB_HEADER_FIXED_BYTES,
    BLOB_HEADER_FIXED_BYTES + IV_BYTES
  );
  const metaCipher = frame.subarray(
    BLOB_HEADER_FIXED_BYTES + IV_BYTES,
    BLOB_HEADER_FIXED_BYTES + metaLen
  );
  const metaRaw = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(metaIv),
        additionalData: utf8(
          `nota:blob-meta:v1|${workspaceId}|${blobId}|${frameIdHex}`
        ),
      },
      blobKey,
      toArrayBuffer(metaCipher)
    )
  );
  const parsedMeta = JSON.parse(textDecoder.decode(metaRaw)) as {
    mime?: unknown;
  };
  const mime =
    typeof parsedMeta.mime === 'string' && parsedMeta.mime
      ? parsedMeta.mime
      : 'application/octet-stream';

  const plainChunks: Uint8Array[] = [];
  let totalPlainBytes = 0;
  let offset = BLOB_HEADER_FIXED_BYTES + metaLen;
  let index = 0;

  while (offset < frame.byteLength) {
    if (offset + 4 + IV_BYTES + GCM_TAG_BYTES > frame.byteLength) {
      throw new Error('Encrypted blob chunk is truncated.');
    }
    const cipherLen = view.getUint32(offset, false);
    const nextOffset = offset + 4 + IV_BYTES + cipherLen;
    if (cipherLen < GCM_TAG_BYTES || nextOffset > frame.byteLength) {
      throw new Error('Encrypted blob chunk length is invalid.');
    }
    const isFinal = nextOffset === frame.byteLength;
    const iv = frame.subarray(offset + 4, offset + 4 + IV_BYTES);
    const cipher = frame.subarray(offset + 4 + IV_BYTES, nextOffset);
    const aad = utf8(
      `nota:blob-chunk:v1|${workspaceId}|${blobId}|${frameIdHex}|${index}|${isFinal ? '1' : '0'}`
    );
    const plain = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(iv),
          additionalData: aad,
        },
        blobKey,
        toArrayBuffer(cipher)
      )
    );
    plainChunks.push(plain);
    totalPlainBytes += plain.byteLength;
    offset = nextOffset;
    index++;
  }

  const data = new Uint8Array(totalPlainBytes);
  let writeOffset = 0;
  for (const chunk of plainChunks) {
    data.set(chunk, writeOffset);
    writeOffset += chunk.byteLength;
  }
  return { data, mime };
}
