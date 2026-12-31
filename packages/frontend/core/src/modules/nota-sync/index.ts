import type { Framework } from '@nota/infra';

import { UrlService } from '../url';
import { NotaSyncService } from './services/nota-sync';

export {
  checkDeviceVersionCompatibility,
  CLIENT_SYNC_SCHEMA_VERSION,
  currentAppVersion,
  currentDeviceLabel,
  currentSyncRelease,
  type DeviceVersionCompatibility,
  getLocalVersionCheckpoint,
  type LocalVersionCheckpointRecord,
  saveWorkspaceVersionCheckpoint,
} from './local-version-ledger';
export { normalizeServerUrl, NotaSyncService } from './services/nota-sync';
export type {
  NotaSyncBlobStorageMode,
  NotaSyncDevice,
  NotaSyncMasterKeyEnvelope,
  NotaSyncProviders,
  NotaSyncQuota,
  NotaSyncRemoteWorkspace,
  NotaSyncStatus,
  NotaSyncUser,
  StoredNotaSyncVault,
} from './types';

export function configureNotaSyncModule(framework: Framework) {
  framework.service(NotaSyncService, [UrlService]);
}
