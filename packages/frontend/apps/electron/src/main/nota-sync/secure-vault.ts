import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { app, safeStorage } from 'electron';

import { logger } from '../logger';

export interface StoredNotaSyncUser {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface StoredNotaSyncVault {
  serverUrl: string;
  accessToken: string;
  expiresAt: string;
  user: StoredNotaSyncUser;
  /**
   * Optional cached 256-bit account master key (base64) encrypted at rest by
   * the OS/file-key store. Cleared immediately whenever the user locks the vault.
   */
  amkBase64?: string | null;
}

const FILE_KEY_PREFIX = 'k1:';
let cachedVault: StoredNotaSyncVault | null | undefined;

function secureVaultPath() {
  return path.join(app.getPath('userData'), 'nota-sync-vault.safe-storage');
}

function fileKey() {
  const keyPath = path.join(app.getPath('userData'), 'nota-sync-vault.key');
  if (fs.existsSync(keyPath)) return fs.readFileSync(keyPath);
  const key = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(keyPath), { mode: 0o700, recursive: true });
  fs.writeFileSync(keyPath, key, { mode: 0o600 });
  return key;
}

function sealVault(plain: string): string {
  if (process.platform !== 'darwin') {
    return safeStorage.encryptString(plain).toString('base64');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', fileKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return (
    FILE_KEY_PREFIX +
    Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
  );
}

function openVault(stored: string): string {
  if (process.platform !== 'darwin') {
    return safeStorage.decryptString(Buffer.from(stored, 'base64'));
  }
  if (!stored.startsWith(FILE_KEY_PREFIX)) {
    throw new Error('Nota Sync vault uses an unsupported format.');
  }
  const raw = Buffer.from(stored.slice(FILE_KEY_PREFIX.length), 'base64');
  if (raw.byteLength < 29) {
    throw new Error('Nota Sync vault payload is truncated.');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    fileKey(),
    raw.subarray(0, 12)
  );
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString('utf8');
}

function requireEncryption() {
  if (process.platform === 'darwin') return;
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure operating-system storage is unavailable.');
  }
  if (
    process.platform === 'linux' &&
    safeStorage.getSelectedStorageBackend() === 'basic_text'
  ) {
    throw new Error(
      'A secure Linux password store is required for Nota Sync vault persistence.'
    );
  }
}

export function parseStoredNotaSyncVault(
  value: unknown
): StoredNotaSyncVault | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const serverUrl = record['serverUrl'];
  const accessToken = record['accessToken'];
  const expiresAt = record['expiresAt'];
  const user = record['user'];
  if (
    typeof serverUrl !== 'string' ||
    !serverUrl ||
    typeof accessToken !== 'string' ||
    !accessToken ||
    typeof expiresAt !== 'string' ||
    !expiresAt ||
    !user ||
    typeof user !== 'object'
  ) {
    return null;
  }
  const userObj = user as Record<string, unknown>;
  if (
    typeof userObj['id'] !== 'string' ||
    !userObj['id'] ||
    typeof userObj['email'] !== 'string' ||
    !userObj['email']
  ) {
    return null;
  }
  const amkBase64 =
    typeof record['amkBase64'] === 'string' && record['amkBase64'].length > 0
      ? record['amkBase64']
      : null;

  return {
    serverUrl,
    accessToken,
    expiresAt,
    user: {
      id: userObj['id'],
      email: userObj['email'],
      displayName:
        typeof userObj['displayName'] === 'string'
          ? userObj['displayName']
          : null,
      avatarUrl:
        typeof userObj['avatarUrl'] === 'string' ? userObj['avatarUrl'] : null,
    },
    amkBase64,
  };
}

function writeEncryptedVault(vault: StoredNotaSyncVault) {
  requireEncryption();
  const filepath = secureVaultPath();
  fs.mkdirSync(path.dirname(filepath), { mode: 0o700, recursive: true });
  const encrypted = sealVault(JSON.stringify(vault));
  const temporaryPath = `${filepath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, encrypted, {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.chmodSync(temporaryPath, 0o600);
  try {
    fs.renameSync(temporaryPath, filepath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EEXIST' && code !== 'EPERM') {
      fs.rmSync(temporaryPath, { force: true });
      throw error;
    }
    try {
      fs.rmSync(filepath, { force: true });
      fs.renameSync(temporaryPath, filepath);
    } catch (replacementError) {
      fs.rmSync(temporaryPath, { force: true });
      throw replacementError;
    }
  }
  fs.chmodSync(filepath, 0o600);
}

export function readSecureNotaSyncVault(): StoredNotaSyncVault | null {
  if (cachedVault !== undefined) return cachedVault;
  const filepath = secureVaultPath();
  if (!fs.existsSync(filepath)) {
    cachedVault = null;
    return null;
  }
  try {
    requireEncryption();
    cachedVault = parseStoredNotaSyncVault(
      JSON.parse(openVault(fs.readFileSync(filepath, 'utf8')))
    );
  } catch (error) {
    logger.error('Failed to read the secure Nota Sync vault', error);
    cachedVault = null;
  }
  return cachedVault;
}

export function saveSecureNotaSyncVault(value: unknown): StoredNotaSyncVault {
  const vault = parseStoredNotaSyncVault(value);
  if (!vault) {
    throw new Error('Invalid Nota Sync vault payload.');
  }
  writeEncryptedVault(vault);
  cachedVault = vault;
  return vault;
}

export function clearSecureNotaSyncVault(): void {
  try {
    fs.rmSync(secureVaultPath(), { force: true });
  } catch (error) {
    logger.error('Failed to remove the secure Nota Sync vault', error);
    throw new Error('Failed to remove the secure Nota Sync vault.', {
      cause: error,
    });
  }
  cachedVault = null;
}

export function resetSecureNotaSyncVaultCacheForTest() {
  cachedVault = undefined;
}
