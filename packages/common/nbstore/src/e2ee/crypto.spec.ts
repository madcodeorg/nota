import { describe, expect, test } from 'vitest';

import {
  decryptBlob,
  decryptBlobKeyTag,
  decryptDocPayload,
  deriveDocUpdateId,
  deriveRemoteBlobId,
  encryptBlob,
  encryptBlobKeyTag,
  encryptDocPayload,
  formatRecoveryKey,
  generateMasterKey,
  generateRecoveryKey,
  generateWorkspaceKey,
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  parseRecoveryKey,
  unwrapMasterKeyWithPassphrase,
  unwrapMasterKeyWithRecoveryKey,
  unwrapWorkspaceKey,
  wrapMasterKeyWithPassphrase,
  wrapMasterKeyWithRecoveryKey,
  wrapWorkspaceKey,
} from './crypto';

describe('nbstore E2EE crypto primitives', () => {
  test('formats and parses Crockford recovery keys and rejects typos', async () => {
    const raw = generateRecoveryKey();
    const formatted = await formatRecoveryKey(raw);
    expect(formatted).toMatch(/^NOTA(-[0-9A-HJKMNP-TV-Z]{4}){14}$/);

    // Tolerates lowercase, spaces, missing prefix, and Crockford I/L/O normalization.
    const parsed = await parseRecoveryKey(
      formatted
        .toLowerCase()
        .replace(/^nota-/, '')
        .replace(/-/g, ' ')
    );
    expect(parsed).toEqual(raw);

    // Flip one character -> checksum fails immediately.
    const last = formatted.at(-1)!;
    const replacement = last === '0' ? '1' : '0';
    const corrupted = formatted.slice(0, -1) + replacement;
    await expect(parseRecoveryKey(corrupted)).rejects.toThrow(/checksum/i);
  });

  test('wraps and unwraps master key with passphrase and recovery key without re-encrypting workspace data', async () => {
    const amk = generateMasterKey();
    const recovery = generateRecoveryKey();
    const wk = generateWorkspaceKey();

    const passEnvelope = await wrapMasterKeyWithPassphrase(
      amk,
      'correct-horse-battery-staple',
      MIN_PBKDF2_ITERATIONS
    );
    const recoveryEnvelope = await wrapMasterKeyWithRecoveryKey(amk, recovery);
    const wrappedWk = await wrapWorkspaceKey(wk, amk, {
      accountId: 'user-1',
      workspaceId: 'ws-1',
    });

    expect(
      await unwrapMasterKeyWithPassphrase(
        passEnvelope,
        'correct-horse-battery-staple'
      )
    ).toEqual(amk);
    await expect(
      unwrapMasterKeyWithPassphrase(passEnvelope, 'wrong-passphrase')
    ).rejects.toThrow();

    expect(
      await unwrapMasterKeyWithRecoveryKey(recoveryEnvelope, recovery)
    ).toEqual(amk);
    await expect(
      unwrapMasterKeyWithRecoveryKey(recoveryEnvelope, generateRecoveryKey())
    ).rejects.toThrow();

    // Rotate passphrase by re-wrapping AMK; workspace key stays intact.
    const rotatedEnvelope = await wrapMasterKeyWithPassphrase(
      amk,
      'new-strong-passphrase',
      MIN_PBKDF2_ITERATIONS
    );
    const recoveredAmk = await unwrapMasterKeyWithPassphrase(
      rotatedEnvelope,
      'new-strong-passphrase'
    );
    expect(
      await unwrapWorkspaceKey(wrappedWk, recoveredAmk, {
        accountId: 'user-1',
        workspaceId: 'ws-1',
      })
    ).toEqual(wk);

    // AAD binds accountId and workspaceId so envelopes cannot be transplanted.
    await expect(
      unwrapWorkspaceKey(wrappedWk, recoveredAmk, {
        accountId: 'user-2',
        workspaceId: 'ws-1',
      })
    ).rejects.toThrow();
    await expect(
      unwrapWorkspaceKey(wrappedWk, recoveredAmk, {
        accountId: 'user-1',
        workspaceId: 'ws-2',
      })
    ).rejects.toThrow();
  });

  test('rejects weak, excessive, or malformed PBKDF2/envelope parameters', async () => {
    const amk = generateMasterKey();
    await expect(
      wrapMasterKeyWithPassphrase(amk, 'passphrase', 1000)
    ).rejects.toThrow(/iterations/i);
    await expect(
      wrapMasterKeyWithPassphrase(amk, 'passphrase', MAX_PBKDF2_ITERATIONS + 1)
    ).rejects.toThrow(/iterations/i);

    const valid = await wrapMasterKeyWithPassphrase(
      amk,
      'passphrase',
      MIN_PBKDF2_ITERATIONS
    );
    await expect(
      unwrapMasterKeyWithPassphrase(
        {
          ...valid,
          kdf: { ...valid.kdf, iterations: MAX_PBKDF2_ITERATIONS + 1 },
        },
        'passphrase'
      )
    ).rejects.toThrow(/iterations/i);
    await expect(
      unwrapMasterKeyWithPassphrase(
        { ...valid, ivBase64: 'AAAA' },
        'passphrase'
      )
    ).rejects.toThrow(/IV/i);
  });

  test('encrypts and decrypts doc payloads with randomized IVs and strict AAD binding', async () => {
    const wk = generateWorkspaceKey();
    const plaintext = new TextEncoder().encode('Secret meeting note content');

    const c1 = await encryptDocPayload(wk, 'ws-a', 'doc-1', plaintext);
    const c2 = await encryptDocPayload(wk, 'ws-a', 'doc-1', plaintext);
    expect(c1).not.toEqual(c2); // Fresh random IV per frame.
    expect(new TextDecoder().decode(c1)).not.toContain('Secret meeting');

    expect(await decryptDocPayload(wk, 'ws-a', 'doc-1', c1)).toEqual(plaintext);
    expect(await decryptDocPayload(wk, 'ws-a', 'doc-1', c2)).toEqual(plaintext);

    // Tampered bit fails authentication.
    const tampered = c1.slice();
    tampered[tampered.length - 1] ^= 0xff;
    await expect(
      decryptDocPayload(wk, 'ws-a', 'doc-1', tampered)
    ).rejects.toThrow();

    // Cross-doc / cross-workspace swap fails AAD verification.
    await expect(decryptDocPayload(wk, 'ws-a', 'doc-2', c1)).rejects.toThrow();
    await expect(decryptDocPayload(wk, 'ws-b', 'doc-1', c1)).rejects.toThrow();
    await expect(
      decryptDocPayload(generateWorkspaceKey(), 'ws-a', 'doc-1', c1)
    ).rejects.toThrow();
  });

  test('derives deterministic workspace-scoped update IDs and obfuscated remote blob IDs', async () => {
    const wk1 = generateWorkspaceKey();
    const wk2 = generateWorkspaceKey();
    const payload = new Uint8Array([1, 2, 3, 4]);

    const id1 = await deriveDocUpdateId(wk1, 'ws-a', 'doc-1', payload);
    const id1Again = await deriveDocUpdateId(wk1, 'ws-a', 'doc-1', payload);
    const id2 = await deriveDocUpdateId(wk2, 'ws-a', 'doc-1', payload);
    expect(id1).toBe(id1Again);
    expect(id1).not.toBe(id2);

    const blobId1 = await deriveRemoteBlobId(
      wk1,
      'ws-a',
      'sha256-of-cat-photo'
    );
    const blobId2 = await deriveRemoteBlobId(
      wk2,
      'ws-a',
      'sha256-of-cat-photo'
    );
    expect(blobId1).not.toBe(blobId2);
    expect(blobId1).toMatch(/^[0-9a-f]{64}$/);

    const tag = await encryptBlobKeyTag(wk1, 'ws-a', 'sha256-of-cat-photo');
    expect(await decryptBlobKeyTag(wk1, 'ws-a', tag)).toBe(
      'sha256-of-cat-photo'
    );
    await expect(decryptBlobKeyTag(wk1, 'ws-b', tag)).rejects.toThrow();
  });

  test('encrypts empty and multi-chunk blobs and rejects chunk reorder, truncation, or cross-blob swap', async () => {
    const wk = generateWorkspaceKey();

    // Empty blob round-trip.
    const emptyFrame = await encryptBlob(
      wk,
      'ws-a',
      'empty-blob',
      new Uint8Array(0),
      { mime: 'text/plain' },
      32
    );
    expect(await decryptBlob(wk, 'ws-a', 'empty-blob', emptyFrame)).toEqual({
      data: new Uint8Array(0),
      mime: 'text/plain',
    });

    // Multi-chunk blob round-trip (100 bytes across 4 chunks of 32 bytes).
    const data = new Uint8Array(100);
    for (let i = 0; i < data.length; i++) data[i] = i;
    const frame = await encryptBlob(
      wk,
      'ws-a',
      'audio-blob',
      data,
      { mime: 'audio/ogg' },
      32
    );
    expect(new TextDecoder().decode(frame)).not.toContain('audio/ogg');

    const decoded = await decryptBlob(wk, 'ws-a', 'audio-blob', frame);
    expect(decoded.data).toEqual(data);
    expect(decoded.mime).toBe('audio/ogg');

    // Cross-blob swap fails.
    await expect(
      decryptBlob(wk, 'ws-a', 'other-blob', frame)
    ).rejects.toThrow();

    // Locate chunks (header fixed size = 29 bytes with 16-byte frameId) to verify truncation and swap resistance.
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const metaLen = view.getUint32(25, false);
    const firstChunkStart = 29 + metaLen;
    const firstCipherLen = view.getUint32(firstChunkStart, false);
    const secondChunkStart = firstChunkStart + 4 + 12 + firstCipherLen;
    const secondCipherLen = view.getUint32(secondChunkStart, false);
    const thirdChunkStart = secondChunkStart + 4 + 12 + secondCipherLen;

    // Truncating after chunk 1 makes chunk 1 appear final -> fails isFinal AAD check.
    const truncated = frame.slice(0, secondChunkStart);
    await expect(
      decryptBlob(wk, 'ws-a', 'audio-blob', truncated)
    ).rejects.toThrow();

    // Swapping chunk 0 and chunk 1 fails chunkIndex AAD check.
    const swapped = frame.slice();
    const chunk0 = frame.slice(firstChunkStart, secondChunkStart);
    const chunk1 = frame.slice(secondChunkStart, thirdChunkStart);
    swapped.set(chunk1, firstChunkStart);
    swapped.set(chunk0, firstChunkStart + chunk1.byteLength);
    await expect(
      decryptBlob(wk, 'ws-a', 'audio-blob', swapped)
    ).rejects.toThrow();

    // Cross-frame splicing between two encryptions of the same blobId must fail frameId AAD check.
    const f1 = await encryptBlob(
      wk,
      'ws-a',
      'same-blob',
      new Uint8Array([1, 2, 3, 4]),
      { mime: 'application/octet-stream' },
      2
    );
    const f2 = await encryptBlob(
      wk,
      'ws-a',
      'same-blob',
      new Uint8Array([5, 6, 7, 8]),
      { mime: 'application/octet-stream' },
      2
    );
    const v1 = new DataView(f1.buffer, f1.byteOffset, f1.byteLength);
    const v2 = new DataView(f2.buffer, f2.byteOffset, f2.byteLength);
    const m1 = v1.getUint32(25, false);
    const m2 = v2.getUint32(25, false);
    const c1Start = 29 + m1;
    const c1Len = 4 + 12 + v1.getUint32(c1Start, false);
    const c2Start = 29 + m2;
    const c2Len = 4 + 12 + v2.getUint32(c2Start, false);
    const spliced = new Uint8Array(
      c1Start + c1Len + (f2.byteLength - (c2Start + c2Len))
    );
    spliced.set(f1.subarray(0, c1Start + c1Len), 0);
    spliced.set(f2.subarray(c2Start + c2Len), c1Start + c1Len);
    await expect(
      decryptBlob(wk, 'ws-a', 'same-blob', spliced)
    ).rejects.toThrow();
  });
});
