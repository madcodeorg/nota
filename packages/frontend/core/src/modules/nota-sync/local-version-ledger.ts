import { NOTA_SYNC_SCHEMA_VERSION } from '@nota/nbstore/e2ee';
import semver from 'semver';

import type { Workspace } from '../workspace';
import type { NotaSyncRemoteWorkspace } from './types';

const LEDGER_STORAGE_KEY = 'nota-local-version-ledger:v1';
export const CLIENT_SYNC_SCHEMA_VERSION = NOTA_SYNC_SCHEMA_VERSION;

export interface LocalVersionCheckpointRecord {
  workspaceId: string;
  appVersion: string;
  syncSchemaVersion: number;
  deviceName: string;
  lastCheckpointAt: string;
  checkpointedPages: number;
  totalCheckpoints: number;
}

export interface DeviceVersionCompatibility {
  currentAppVersion: string;
  lastRemoteAppVersion: string | null;
  lastRemoteDeviceName: string | null;
  hasVersionMismatch: boolean;
  needsUpdate: boolean;
}

export function currentDeviceLabel(): string {
  if (BUILD_CONFIG.isElectron) return 'Nota Desktop';
  if (BUILD_CONFIG.isIOS) return 'Nota iOS';
  if (BUILD_CONFIG.isAndroid) return 'Nota Android';
  if (BUILD_CONFIG.isMobileWeb) return 'Nota Mobile Web';
  return 'Nota Web';
}

export function currentAppVersion(): string {
  // Rspack substitutes individual properties. BUILD_CONFIG itself is not a runtime global.
  return BUILD_CONFIG.appVersion;
}

// Older servers compare the entire version string. Report the release shared by
// beta and stable builds for sync, keeping the full build in local checkpoints.
export function currentSyncRelease(): string {
  const version = currentAppVersion();
  const parsed = semver.parse(version);
  return parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : version;
}

function readAllLedgerEntries(): Record<string, LocalVersionCheckpointRecord> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalVersionCheckpointRecord>;
  } catch {
    return {};
  }
}

export function getLocalVersionCheckpoint(
  workspaceId: string
): LocalVersionCheckpointRecord | null {
  return readAllLedgerEntries()[workspaceId] ?? null;
}

function writeLocalVersionCheckpoint(
  record: LocalVersionCheckpointRecord
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const all = readAllLedgerEntries();
    all[record.workspaceId] = record;
    localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

/**
 * Saves an immediate on-device version checkpoint across all pages in this workspace
 * using nbstore's local HistoricalDocStorage (SQLite on Desktop/iOS/Android,
 * IndexedDB on Web). Works 100% offline even when cloud backup is disabled.
 */
export async function saveWorkspaceVersionCheckpoint(
  workspace: Workspace
): Promise<LocalVersionCheckpointRecord> {
  const storage = workspace.engine.doc.storage;
  const supported = (await storage.isHistorySupported?.()) ?? false;
  if (!supported || !storage.createCheckpoint) {
    throw new Error(
      'Local version checkpoints are not supported by this workspace storage.'
    );
  }

  await workspace.engine.doc.waitForUpdated();
  const clocks = await storage.getDocTimestamps();
  const docIds = new Set<string>([
    workspace.docCollection.doc.guid,
    ...workspace.docCollection.docs.keys(),
    ...Object.keys(clocks),
  ]);

  let checkpointedPages = 0;
  for (const docId of docIds) {
    const snap = await storage.createCheckpoint(docId);
    if (snap) checkpointedPages++;
  }

  const previous = getLocalVersionCheckpoint(workspace.id);
  const record: LocalVersionCheckpointRecord = {
    workspaceId: workspace.id,
    appVersion: currentAppVersion(),
    syncSchemaVersion: CLIENT_SYNC_SCHEMA_VERSION,
    deviceName: currentDeviceLabel(),
    lastCheckpointAt: new Date().toISOString(),
    checkpointedPages,
    totalCheckpoints: (previous?.totalCheckpoints ?? 0) + 1,
  };
  writeLocalVersionCheckpoint(record);
  return record;
}

export function checkDeviceVersionCompatibility(
  workspaceId: string,
  remoteWorkspaces: readonly NotaSyncRemoteWorkspace[],
  localVersion = currentAppVersion()
): DeviceVersionCompatibility {
  const match = remoteWorkspaces.find(ws => ws.id === workspaceId);
  const lastRemoteAppVersion = match?.lastSyncAppVersion ?? null;
  const lastRemoteDeviceName = match?.lastSyncDeviceName ?? null;
  const remote = lastRemoteAppVersion && semver.parse(lastRemoteAppVersion);
  const local = semver.parse(localVersion);
  const compared = local && remote ? local.compareMain(remote) : 0;
  return {
    currentAppVersion: localVersion,
    lastRemoteAppVersion,
    lastRemoteDeviceName,
    hasVersionMismatch: compared !== 0,
    needsUpdate: compared < 0,
  };
}
