import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
  userDataDir: '',
}));

vi.mock('electron', () => ({
  app: {
    getPath: () => state.userDataDir,
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const s = buf.toString('utf8');
      if (!s.startsWith('enc:')) throw new Error('Invalid cipher');
      return s.slice(4);
    },
  },
}));

vi.mock('../../src/main/logger', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  clearSecureNotaSyncVault,
  parseStoredNotaSyncVault,
  readSecureNotaSyncVault,
  resetSecureNotaSyncVaultCacheForTest,
  saveSecureNotaSyncVault,
} from '../../src/main/nota-sync/secure-vault';

beforeEach(() => {
  state.userDataDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'nota-vault-test-')
  );
  resetSecureNotaSyncVaultCacheForTest();
});

afterEach(() => {
  resetSecureNotaSyncVaultCacheForTest();
  if (state.userDataDir) {
    fs.rmSync(state.userDataDir, { recursive: true, force: true });
  }
});

describe('Electron secure Nota Sync vault', () => {
  test('encrypts access token and AMK at rest and restores them across restarts', () => {
    expect(readSecureNotaSyncVault()).toBeNull();

    const saved = saveSecureNotaSyncVault({
      serverUrl: 'https://api.thenota.app',
      accessToken: 'super-secret-session-token-1234',
      expiresAt: '2027-01-01T00:00:00.000Z',
      user: {
        id: 'user-1',
        email: 'alice@example.com',
        displayName: 'Alice',
        avatarUrl: null,
      },
      amkBase64: 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=',
    });
    expect(saved.user.email).toBe('alice@example.com');

    // Disk file must NOT contain plaintext session token or AMK.
    const rawOnDisk = fs.readFileSync(
      path.join(state.userDataDir, 'nota-sync-vault.safe-storage'),
      'utf8'
    );
    expect(rawOnDisk).not.toContain('super-secret-session-token-1234');
    expect(rawOnDisk).not.toContain(
      'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY='
    );

    // Clear in-memory cache (simulating app restart) and reload from disk.
    resetSecureNotaSyncVaultCacheForTest();
    const reloaded = readSecureNotaSyncVault();
    expect(reloaded).toEqual(saved);

    // Clear removes the vault file completely.
    clearSecureNotaSyncVault();
    expect(readSecureNotaSyncVault()).toBeNull();
    expect(
      fs.existsSync(
        path.join(state.userDataDir, 'nota-sync-vault.safe-storage')
      )
    ).toBe(false);
  });

  test('rejects malformed vault payloads', () => {
    expect(parseStoredNotaSyncVault(null)).toBeNull();
    expect(parseStoredNotaSyncVault({ serverUrl: 'https://a' })).toBeNull();
    expect(() => saveSecureNotaSyncVault({ bad: true })).toThrow(
      /invalid nota sync vault/i
    );
  });
});
