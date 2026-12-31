import { app, BrowserWindow } from 'electron';

import { startHidden } from '../config';
import { logger } from '../logger';
import { getMainWindow, initAndShowMainWindow } from './main-window';
import { getOrCreateOnboardingWindow } from './onboarding';
import { launchStage } from './stage';

export function setupActivation(activate: () => void) {
  if (!startHidden) {
    app.on('activate', activate);
    return;
  }

  // macOS can emit activate during a background launch. Wait for actual
  // foreground activation and let Quick Note finish claiming focus first.
  function onFirstActive() {
    setImmediate(() => {
      if (!app.isActive() || BrowserWindow.getFocusedWindow()) {
        app.once('did-become-active', onFirstActive);
        return;
      }
      app.on('activate', activate);
      activate();
    });
  }
  app.once('did-become-active', onFirstActive);
}

/**
 * Launch app depending on launch stage
 */
export async function launch({ hidden = false } = {}) {
  try {
    if (hidden) {
      if (launchStage.value === 'main') await getMainWindow();
      return;
    }
    if (launchStage.value === 'onboarding') {
      const window = await getOrCreateOnboardingWindow();
      window.show();
      return;
    }
    await initAndShowMainWindow();
  } catch (e) {
    logger.error('Failed to restore or create window:', e);
  }
}
