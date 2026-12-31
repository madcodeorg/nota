import {
  formatRecoveryKey,
  generateRecoveryKey,
  generateWorkspaceKey,
  parseRecoveryKey,
  unwrapWorkspaceKey,
  type WrappedWorkspaceKey,
  wrapWorkspaceKey,
} from '@nota/nbstore/e2ee';
import { createStore, get, set } from 'idb-keyval';

// The namespace pins the format even if a local metadata record goes missing.
// Old Drive clients only discover ws_*_meta.json, never these manifests.
export const encryptedDriveId = /^gd1-[A-Za-z0-9_-]{21}$/;
export const driveManifestPrefix = 'nota-drive-key-v1-';

export type DriveKeyContext = { workspaceId: string; accountId: string };

type DeviceRecord = {
  deviceKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  sealed: ArrayBuffer;
  saved: boolean;
};

let store: ReturnType<typeof createStore> | undefined;
function deviceStore() {
  return (store ??= createStore('nota-drive-keys-v1', 'keys'));
}

function keyId(context: DriveKeyContext) {
  return JSON.stringify([context.accountId, context.workspaceId]);
}

async function remember(
  context: DriveKeyContext,
  recovery: Uint8Array,
  saved: boolean
) {
  const deviceKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(keyId(context)),
    },
    deviceKey,
    new Uint8Array(recovery)
  );
  await set(keyId(context), { deviceKey, iv, sealed, saved }, deviceStore());
}

export async function getDriveRecovery(context: DriveKeyContext) {
  const record = await get<DeviceRecord>(keyId(context), deviceStore());
  if (!record) return null;
  const bytes = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: record.iv,
      additionalData: new TextEncoder().encode(keyId(context)),
    },
    record.deviceKey,
    record.sealed
  );
  return { recovery: new Uint8Array(bytes), saved: record.saved };
}

export async function confirmDriveRecovery(context: DriveKeyContext) {
  const record = await get<DeviceRecord>(keyId(context), deviceStore());
  if (!record) throw new Error('This device no longer has the recovery code.');
  await set(keyId(context), { ...record, saved: true }, deviceStore());
}

export async function createDriveEnvelope(context: DriveKeyContext) {
  const recovery = generateRecoveryKey();
  const envelope = await wrapWorkspaceKey(
    generateWorkspaceKey(),
    recovery,
    context
  );
  await remember(context, recovery, false);
  // Check that this runtime can round-trip a non-extractable CryptoKey before
  // publishing a workspace that would otherwise be impossible to recover.
  if (!(await readDriveKey(context, envelope)))
    throw new Error('Unable to save the Drive encryption key on this device.');
  return envelope;
}

export async function readDriveKey(
  context: DriveKeyContext,
  envelope: WrappedWorkspaceKey
) {
  const device = await getDriveRecovery(context);
  return device ? unwrapWorkspaceKey(envelope, device.recovery, context) : null;
}

export async function unlockDriveKey(
  context: DriveKeyContext,
  envelope: WrappedWorkspaceKey,
  code: string
) {
  const recovery = await parseRecoveryKey(code);
  await unwrapWorkspaceKey(envelope, recovery, context);
  await remember(context, recovery, true);
}

export async function driveRecoveryCode(context: DriveKeyContext) {
  const device = await getDriveRecovery(context);
  return (
    device && {
      code: await formatRecoveryKey(device.recovery),
      saved: device.saved,
    }
  );
}
