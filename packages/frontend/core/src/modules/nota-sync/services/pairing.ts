import { base64UrlToBytes, bytesToBase64Url } from '@nota/nbstore/e2ee';

const curve = { name: 'ECDH', namedCurve: 'P-256' };
const prefix = 'nota-pair-v1';
const encoder = new TextEncoder();

interface PairingRequest {
  requestId: string;
  receiverPublicKey: string;
}

export interface PairingApproval {
  senderPublicKey: string;
  iv: string;
  ciphertext: string;
}

function decode(value: string, length: number) {
  if (
    typeof value !== 'string' ||
    value.length !== Math.ceil((length * 4) / 3) ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new Error('Invalid pairing data.');
  }
  const bytes = new Uint8Array(base64UrlToBytes(value));
  if (bytesToBase64Url(bytes) !== value)
    throw new Error('Invalid pairing data.');
  return bytes;
}

export async function generatePairingKeys() {
  const keys = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
  const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
  return {
    publicKey: bytesToBase64Url(new Uint8Array(raw)),
    privateKey: keys.privateKey,
  };
}

export function pairingQr({ requestId, receiverPublicKey }: PairingRequest) {
  decode(requestId, 32);
  return [prefix, requestId, receiverPublicKey].join('.');
}

// The approver uses the key from the scanned screen, never a server-provided
// key. Bind both ephemeral keys, the request and the account to the exchange.
async function transferKey(
  privateKey: CryptoKey,
  request: PairingRequest,
  senderPublicKey: string,
  accountId: string,
  usage: 'encrypt' | 'decrypt'
) {
  const { requestId, receiverPublicKey } = request;
  const peer = decode(
    usage === 'encrypt' ? receiverPublicKey : senderPublicKey,
    65
  );
  if (peer[0] !== 4) throw new Error('Invalid pairing key.');
  const publicKey = await crypto.subtle.importKey(
    'raw',
    peer,
    curve,
    false,
    []
  );
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  );
  try {
    const material = await crypto.subtle.importKey(
      'raw',
      shared,
      'HKDF',
      false,
      ['deriveKey']
    );
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: decode(requestId, 32),
        info: encoder.encode(
          JSON.stringify([
            prefix,
            accountId,
            receiverPublicKey,
            senderPublicKey,
          ])
        ),
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage]
    );
  } finally {
    new Uint8Array(shared).fill(0);
  }
}

export async function sealPairingKey(
  qrText: string,
  accountId: string,
  masterKey: Uint8Array
): Promise<PairingRequest & PairingApproval> {
  const match = /^nota-pair-v1\.([\w-]{43})\.([\w-]{87})$/.exec(qrText);
  if (!match)
    throw new Error(
      'Scan the pairing code shown in Nota on your other device.'
    );
  const request = { requestId: match[1], receiverPublicKey: match[2] };
  const { privateKey, publicKey: senderPublicKey } =
    await generatePairingKeys();
  const key = await transferKey(
    privateKey,
    request,
    senderPublicKey,
    accountId,
    'encrypt'
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    masterKey as Uint8Array<ArrayBuffer>
  );
  return {
    ...request,
    senderPublicKey,
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
  };
}

export async function openPairingKey(
  request: PairingRequest & { privateKey: CryptoKey },
  approval: PairingApproval,
  accountId: string
) {
  const key = await transferKey(
    request.privateKey,
    request,
    approval.senderPublicKey,
    accountId,
    'decrypt'
  );
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(approval.iv, 12) },
      key,
      decode(approval.ciphertext, 48)
    )
  );
}
