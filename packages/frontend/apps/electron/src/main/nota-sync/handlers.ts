import { onboardingViewUrl } from '../../shared/internal-origin';
import {
  beginLoopbackAuthFlow,
  cancelLoopbackAuthFlow,
  pollLoopbackAuthFlow,
} from '../auth/loopback-server';
import {
  isTrustedGoogleSessionWorkbenchId,
  isTrustedOnboardingRenderer,
} from '../google-auth/trusted-renderer';
import type { NamespaceHandlers } from '../type';
import { getOnboardingWindow } from '../windows-manager/onboarding';
import { WebContentViewsManager } from '../windows-manager/tab-views';
import {
  clearSecureNotaSyncVault,
  readSecureNotaSyncVault,
  saveSecureNotaSyncVault,
} from './secure-vault';

async function requireMainWorkspaceRenderer(
  event: Electron.IpcMainInvokeEvent
) {
  const workbenchId =
    WebContentViewsManager.instance.getWorkbenchIdFromWebContentsId(
      event.sender.id
    );
  if (isTrustedGoogleSessionWorkbenchId(workbenchId)) return;
  const onboarding = await getOnboardingWindow();
  if (
    event.senderFrame === event.sender.mainFrame &&
    isTrustedOnboardingRenderer(
      event.sender.id,
      event.senderFrame?.url ?? '',
      onboarding?.webContents.id,
      onboardingViewUrl
    )
  ) {
    return;
  }
  throw new Error(
    'Nota Sync vault access is restricted to the main workspace window.'
  );
}

export const notaSyncHandlers = {
  beginLoopbackFlow: async event => {
    await requireMainWorkspaceRenderer(event);
    return beginLoopbackAuthFlow();
  },
  cancelLoopbackFlow: async (event, flowId: string) => {
    await requireMainWorkspaceRenderer(event);
    cancelLoopbackAuthFlow(flowId);
  },
  clearVault: async event => {
    await requireMainWorkspaceRenderer(event);
    clearSecureNotaSyncVault();
  },
  getVault: async event => {
    await requireMainWorkspaceRenderer(event);
    return readSecureNotaSyncVault();
  },
  pollLoopbackFlow: async (event, flowId: string) => {
    await requireMainWorkspaceRenderer(event);
    return pollLoopbackAuthFlow(flowId);
  },
  setVault: async (event, vault: unknown) => {
    await requireMainWorkspaceRenderer(event);
    return saveSecureNotaSyncVault(vault);
  },
} satisfies NamespaceHandlers;
