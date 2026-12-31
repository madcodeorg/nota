import { bytesToBase64Url, generateMasterKey } from '@nota/nbstore/e2ee';
import { expect, test } from 'vitest';

import {
  generatePairingKeys,
  openPairingKey,
  pairingQr,
  sealPairingKey,
} from './pairing';

test('only the originating device can decrypt a transfer for this account and request', async () => {
  const { privateKey, publicKey } = await generatePairingKeys();
  expect(privateKey.extractable).toBe(false);
  const request = {
    requestId: bytesToBase64Url(generateMasterKey()),
    receiverPublicKey: publicKey,
    privateKey,
  };
  const key = generateMasterKey();
  const qr = pairingQr(request);
  expect(qr).toBe('nota-pair-v1.' + request.requestId + '.' + publicKey);
  const sealed = await sealPairingKey(qr, 'user', key);
  expect(sealed.iv).toHaveLength(16);
  expect(sealed.ciphertext).toHaveLength(64);
  expect(await openPairingKey(request, sealed, 'user')).toEqual(key);
  await expect(openPairingKey(request, sealed, 'other-user')).rejects.toThrow();
  await expect(
    openPairingKey(
      { ...request, privateKey: (await generatePairingKeys()).privateKey },
      sealed,
      'user'
    )
  ).rejects.toThrow();
  await expect(
    openPairingKey(
      { ...request, requestId: bytesToBase64Url(generateMasterKey()) },
      sealed,
      'user'
    )
  ).rejects.toThrow();
  await expect(
    openPairingKey(request, { ...sealed, ciphertext: 'A'.repeat(64) }, 'user')
  ).rejects.toThrow();
});

test('rejects unrelated codes, malformed requests and invalid public points', async () => {
  const key = generateMasterKey();
  const requestId = bytesToBase64Url(generateMasterKey());
  for (const qr of [
    'https://example.org',
    'NOTA-recovery',
    'nota-pair-v1.' + requestId + '.' + 'A'.repeat(87),
  ]) {
    await expect(sealPairingKey(qr, 'user', key)).rejects.toThrow();
  }
});
