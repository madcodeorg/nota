// Please add modules to `external` in `rollupOptions` to avoid wrong bundling.
import type { MessagePort } from 'node:worker_threads';

import type { EventBasedChannel } from 'async-call-rpc';
import { AsyncCall } from 'async-call-rpc';
import { ipcRenderer } from 'electron';

import {
  type ExposedMeta,
  type HelperToRenderer,
  NOTA_API_CHANNEL_NAME,
  NOTA_EVENT_CHANNEL_NAME,
  NOTA_EVENT_SUBSCRIBE_CHANNEL_NAME,
  type RendererToHelper,
} from '../shared/type';

type Schema =
  'nota' | 'nota-canary' | 'nota-beta' | 'nota-internal' | 'nota-dev';

const VALID_BUILD_TYPES = new Set(['stable', 'beta', 'canary', 'internal']);
const envBuildType = (process.env.BUILD_TYPE || 'canary').trim().toLowerCase();
if (!VALID_BUILD_TYPES.has(envBuildType)) {
  throw new Error(`Invalid BUILD_TYPE: ${envBuildType}`);
}
const buildType = envBuildType as 'stable' | 'beta' | 'canary' | 'internal';
const isDev = process.env.NODE_ENV === 'development';
let scheme =
  buildType === 'stable' ? 'nota' : (`nota-${envBuildType}` as Schema);
scheme = isDev ? 'nota-dev' : scheme;

export const appInfo = {
  electron: true,
  windowName:
    process.argv.find(arg => arg.startsWith('--window-name='))?.split('=')[1] ??
    'unknown',
  viewId:
    process.argv.find(arg => arg.startsWith('--view-id='))?.split('=')[1] ??
    'unknown',
  scheme,
};

export type AppInfo = typeof appInfo;

function getMainAPIs() {
  const meta: ExposedMeta = (() => {
    const val = process.argv
      .find(arg => arg.startsWith('--main-exposed-meta='))
      ?.split('=')[1];

    return val ? JSON.parse(val) : null;
  })();

  // main handlers that can be invoked from the renderer process
  const apis: any = (() => {
    const { handlers: handlersMeta } = meta;

    const all = handlersMeta.map(([namespace, functionNames]) => {
      const namespaceApis = functionNames.map(name => {
        const channel = `${namespace}:${name}`;
        return [
          name,
          (...args: any[]) => {
            return ipcRenderer.invoke(NOTA_API_CHANNEL_NAME, channel, ...args);
          },
        ];
      });
      return [namespace, Object.fromEntries(namespaceApis)];
    });

    return Object.fromEntries(all);
  })();

  // main events that can be listened to from the renderer process
  const events: any = (() => {
    const { events: eventsMeta } = meta;

    // channel -> callback[]
    const listenersMap = new Map<string, ((...args: any[]) => void)[]>();
    const subscribeCounts = new Map<string, number>();

    const subscribe = (channel: string) => {
      const count = (subscribeCounts.get(channel) ?? 0) + 1;
      subscribeCounts.set(channel, count);
      if (count === 1) {
        ipcRenderer.send(
          NOTA_EVENT_SUBSCRIBE_CHANNEL_NAME,
          'subscribe',
          channel
        );
      }
    };

    const unsubscribe = (channel: string) => {
      const count = (subscribeCounts.get(channel) ?? 0) - 1;
      if (count <= 0) {
        subscribeCounts.delete(channel);
        ipcRenderer.send(
          NOTA_EVENT_SUBSCRIBE_CHANNEL_NAME,
          'unsubscribe',
          channel
        );
      } else {
        subscribeCounts.set(channel, count);
      }
    };

    ipcRenderer.on(NOTA_EVENT_CHANNEL_NAME, (_event, channel, ...args) => {
      if (typeof channel !== 'string') {
        console.error('invalid ipc event', channel);
        return;
      }
      const [namespace, name] = channel.split(':');
      if (!namespace || !name) {
        console.error('invalid ipc event', channel);
        return;
      }
      const listeners = listenersMap.get(channel) ?? [];
      listeners.forEach(listener => listener(...args));
    });

    const all = eventsMeta.map(([namespace, eventNames]) => {
      const namespaceEvents = eventNames.map(name => {
        const channel = `${namespace}:${name}`;
        return [
          name,
          (callback: (...args: any[]) => void) => {
            listenersMap.set(channel, [
              ...(listenersMap.get(channel) ?? []),
              callback,
            ]);
            subscribe(channel);

            return () => {
              const listeners = listenersMap.get(channel) ?? [];
              const index = listeners.indexOf(callback);
              if (index === -1) {
                return;
              }
              listeners.splice(index, 1);
              unsubscribe(channel);
              if (listeners.length === 0) {
                listenersMap.delete(channel);
              } else {
                listenersMap.set(channel, listeners);
              }
            };
          },
        ];
      });
      return [namespace, Object.fromEntries(namespaceEvents)];
    });
    return Object.fromEntries(all);
  })();

  return { apis, events };
}

const helperPort = new Promise<MessagePort>(resolve =>
  ipcRenderer.on('helper-connection', e => {
    console.info('[preload] helper-connection', e);
    resolve(e.ports[0]);
  })
);

const createMessagePortChannel = (port: MessagePort): EventBasedChannel => {
  return {
    on(listener) {
      const listen = (e: MessageEvent) => {
        listener(e.data);
      };
      port.addEventListener('message', listen as any);
      port.start();
      return () => {
        port.removeEventListener('message', listen as any);
        try {
          port.close();
        } catch (err) {
          console.error('[helper] close port error', err);
        }
      };
    },
    send(data) {
      port.postMessage(data);
    },
  };
};

function getHelperAPIs() {
  const eventListeners = new Map<string, Set<(...args: any[]) => void>>();
  const meta: ExposedMeta | null = (() => {
    const val = process.argv
      .find(arg => arg.startsWith('--helper-exposed-meta='))
      ?.split('=')[1];

    return val ? JSON.parse(val) : null;
  })();

  const rendererToHelperServer: RendererToHelper = {
    postEvent: (channel, ...args) => {
      const listeners = eventListeners.get(channel);
      if (listeners) {
        for (const listener of listeners) {
          listener(...args);
        }
      }
    },
  };

  const rpc = AsyncCall<HelperToRenderer>(rendererToHelperServer, {
    channel: helperPort.then(helperPort =>
      createMessagePortChannel(helperPort)
    ),
    log: false,
  });

  const toHelperHandler = (namespace: string, name: string) => {
    return rpc[`${namespace}:${name}`];
  };

  const toHelperEventSubscriber = (namespace: string, name: string) => {
    const channel = `${namespace}:${name}`;
    return (callback: (...args: any[]) => void) => {
      let listeners = eventListeners.get(channel);
      if (!listeners) {
        listeners = new Set();
        eventListeners.set(channel, listeners);
      }
      listeners.add(callback);
      return () => {
        listeners?.delete(callback);
        if (listeners?.size === 0) {
          eventListeners.delete(channel);
        }
      };
    };
  };

  const setup = (meta: ExposedMeta) => {
    const { handlers, events } = meta;

    const helperHandlers = Object.fromEntries(
      handlers.map(([namespace, functionNames]) => {
        return [
          namespace,
          Object.fromEntries(
            functionNames.map(name => {
              return [name, toHelperHandler(namespace, name)];
            })
          ),
        ];
      })
    );

    const helperEvents = Object.fromEntries(
      events.map(([namespace, eventNames]) => {
        return [
          namespace,
          Object.fromEntries(
            eventNames.map(name => {
              return [name, toHelperEventSubscriber(namespace, name)];
            })
          ),
        ];
      })
    );
    return [helperHandlers, helperEvents];
  };

  if (meta) {
    const [apis, events] = setup(meta);
    return { apis, events };
  } else {
    return { apis: {}, events: {} };
  }
}

const mainAPIs = getMainAPIs();
const helperAPIs = getHelperAPIs();

export const apis = {
  ...mainAPIs.apis,
  ...helperAPIs.apis,
};

export const events = {
  ...mainAPIs.events,
  ...helperAPIs.events,
};
