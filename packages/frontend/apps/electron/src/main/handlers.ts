import { ipcMain } from 'electron';

import { NOTA_API_CHANNEL_NAME } from '../shared/type';
import { calendarHandlers } from './calendar';
import { clipboardHandlers } from './clipboard';
import { configStorageHandlers } from './config-storage';
import { findInPageHandlers } from './find-in-page';
import { googleAuthHandlers } from './google-auth/handlers';
import { getLogFilePath, logger, revealLogFile } from './logger';
import { notaSyncHandlers } from './nota-sync/handlers';
import { quickCaptureHandlers } from './quick-capture';
import { recordingHandlers } from './recording';
import { checkSource } from './security-restrictions';
import { sharedStorageHandlers } from './shared-storage';
import { uiHandlers } from './ui/handlers';
import { updaterHandlers } from './updater';
import { popupHandlers } from './windows-manager/popup';
import { workerHandlers } from './worker/handlers';

export const debugHandlers = {
  revealLogFile: async () => {
    return revealLogFile();
  },
  logFilePath: async () => {
    return getLogFilePath();
  },
};

let currentMainLanguage = 'en';

export const i18nHandlers = {
  changeLanguage: async (_: Electron.IpcMainInvokeEvent, language: string) => {
    currentMainLanguage = language || 'en';
  },
};

export const getCurrentMainLanguage = () => currentMainLanguage;

// Note: all of these handlers will be the single-source-of-truth for the apis exposed to the renderer process
export const allHandlers = {
  debug: debugHandlers,
  ui: uiHandlers,
  clipboard: clipboardHandlers,
  updater: updaterHandlers,
  configStorage: configStorageHandlers,
  findInPage: findInPageHandlers,
  googleAuth: googleAuthHandlers,
  notaSync: notaSyncHandlers,
  sharedStorage: sharedStorageHandlers,
  worker: workerHandlers,
  recording: recordingHandlers,
  calendar: calendarHandlers,
  popup: popupHandlers,
  quickCapture: quickCaptureHandlers,
  i18n: i18nHandlers,
};

export const registerHandlers = () => {
  const handleIpcMessage = async (
    e: Electron.IpcMainInvokeEvent,
    ...args: any[]
  ) => {
    // args[0] is the `{namespace:key}`
    if (!checkSource(e) || typeof args[0] !== 'string') {
      logger.error('invalid ipc message', args);
      return;
    }
    const channel = args[0] as string;
    const [namespace, key] = channel.split(':');

    if (!namespace || !key) {
      logger.error('invalid ipc message', args);
      return;
    }

    // @ts-expect-error - ignore here
    const handler = allHandlers[namespace]?.[key];

    if (!handler) {
      logger.error('handler not found for ', args[0]);
      return;
    }

    const start = Date.now();
    const realArgs = args.slice(1);
    const result = await handler(e, ...realArgs);

    logger.debug(
      '[ipc-api]',
      channel,
      realArgs.filter(
        arg => typeof arg !== 'function' && typeof arg !== 'object'
      ),
      '-',
      Date.now() - start,
      'ms'
    );

    if (process.env.NODE_ENV === 'development') {
      try {
        structuredClone(result);
      } catch (error) {
        logger.error(
          `ipc handler returned a non-cloneable result for ${channel}`,
          error
        );
        return null;
      }
    }

    return result;
  };

  ipcMain.handle(NOTA_API_CHANNEL_NAME, async (e, ...args: any[]) => {
    try {
      return await handleIpcMessage(e, ...args);
    } catch (error) {
      logger.error(`error in ipc handler when calling ${args[0]}`, error);
      // First launch must receive failure so the welcome can remain retryable.
      if (args[0] === 'ui:handleOpenMainApp') throw error;
      return null;
    }
  });

  ipcMain.on(NOTA_API_CHANNEL_NAME, (e, ...args: any[]) => {
    if (!checkSource(e)) return;

    handleIpcMessage(e, ...args)
      .then(ret => {
        e.returnValue = ret;
      })
      .catch(() => {
        // never throw
      });
  });
};
