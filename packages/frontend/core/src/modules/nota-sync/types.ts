import type {
  PassphraseKeyEnvelope,
  RecoveryKeyEnvelope,
  WrappedWorkspaceKey,
} from '@nota/nbstore/e2ee';

export type NotaSyncStatus =
  | 'signed-out'
  | 'connecting'
  | 'signed-in-needs-setup'
  | 'signed-in-locked'
  | 'unlocked';

export type NotaSyncBlobStorageMode = 'nota-s3' | 'google-drive' | 'none';

export interface NotaSyncUser {
  id: string;
  email: string;
  canAddPassword?: boolean;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface NotaSyncDevice {
  deviceName: string | null;
  signedInAt: string;
  current: boolean;
}

export interface NotaSyncQuota {
  plan?: 'free' | 'plus';
  billing?: {
    action: 'checkout' | 'portal';
    quotaBytes: number;
    maxBlobBytes: number;
  };
  usedBytes: number;
  quotaBytes: number;
  maxBlobBytes: number;
  blobStorageEnabled: boolean;
}

export interface NotaSyncProviders {
  accountUnlock?: boolean;
  emailPassword: boolean;
  emailVerification?: boolean;
  passwordReset?: boolean;
  accountDeletion?: boolean;
  googleOAuth: boolean;
  appleOAuth?: boolean;
  blobStorageEnabled: boolean;
  defaultQuotaBytes: number;
  maxBlobBytes: number;
  syncSchemaVersion?: number;
}

export interface NotaSyncMasterKeyEnvelope {
  version: number;
  passphraseEnvelope: PassphraseKeyEnvelope | { kind: 'none' };
  // The v1 API stores two JSON objects. Account unlock can coexist with a
  // manually generated recovery key without replacing the original wrapper.
  recoveryEnvelope: (RecoveryKeyEnvelope | { kind: 'none' }) & {
    account?: RecoveryKeyEnvelope;
  };
  updatedAt: string;
}

export interface NotaSyncRemoteWorkspace {
  id: string;
  wrappedWorkspaceKey: WrappedWorkspaceKey;
  blobStorageMode: NotaSyncBlobStorageMode;
  lastSyncAppVersion?: string | null;
  lastSyncDeviceName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredNotaSyncVault {
  serverUrl: string;
  accessToken: string;
  expiresAt: string;
  user: NotaSyncUser;
  amkBase64?: string | null;
}
