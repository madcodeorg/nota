import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Haptics } from '@capacitor/haptics';
import { Keyboard, KeyboardStyle } from '@capacitor/keyboard';
import { AffineContext } from '@nota/core/components/context';
import { AppFallback } from '@nota/core/mobile/components/app-fallback';
import { configureMobileModules } from '@nota/core/mobile/modules';
import { HapticProvider } from '@nota/core/mobile/modules/haptics';
import { MobileAppContext } from '@nota/core/mobile/modules/native-app';
import { NavigationGestureProvider } from '@nota/core/mobile/modules/navigation-gesture';
import { VirtualKeyboardProvider } from '@nota/core/mobile/modules/virtual-keyboard';
import { router } from '@nota/core/mobile/router';
import { configureCommonModules } from '@nota/core/modules';
import {
  AuthProvider,
  AuthService,
  DefaultServerService,
  ServerScope,
  ServerService,
  ServersService,
} from '@nota/core/modules/cloud';
import { DocsService } from '@nota/core/modules/doc';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { GlobalContextService } from '@nota/core/modules/global-context';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import { I18nProvider } from '@nota/core/modules/i18n';
import { LifecycleService } from '@nota/core/modules/lifecycle';
import {
  AppleSignInProvider,
  NotaSyncService,
} from '@nota/core/modules/nota-sync';
import {
  configureLocalStorageStateStorageImpls,
  NbstoreProvider,
} from '@nota/core/modules/storage';
import { PopupWindowProvider } from '@nota/core/modules/url';
import { ClientSchemeProvider } from '@nota/core/modules/url/providers/client-schema';
import {
  configureBrowserWorkbenchModule,
  WorkbenchService,
} from '@nota/core/modules/workbench';
import {
  getAFFiNEWorkspaceSchema,
  WorkspacesService,
} from '@nota/core/modules/workspace';
import { configureBrowserWorkspaceFlavours } from '@nota/core/modules/workspace-engine';
import { I18n } from '@nota/i18n';
import { Framework, FrameworkRoot, getCurrentStore } from '@nota/infra';
import { OpClient } from '@nota/infra/op';
import { collectTransferables } from '@nota/mobile-shared/nbstore/rpc';
import { installMobileSecureApis } from '@nota/mobile-shared/secure-storage';
import { createMobileUpdates } from '@nota/mobile-shared/updates';
import { bindNativeDBApis } from '@nota/nbstore/sqlite';
import { StoreManagerClient } from '@nota/nbstore/worker/client';
import { setTelemetryTransport } from '@nota/track';
import { AsyncCall } from 'async-call-rpc';
import { useTheme } from 'next-themes';
import { Suspense, useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';

import { BlocksuiteMenuConfigProvider } from './bs-menu-config';
import { ModalConfigProvider } from './modal-config';
import { getOrCreateNbstoreWorker } from './nbstore-worker-boot';
import { Auth } from './plugins/auth';
import { NbStoreNativeDBApis } from './plugins/nbstore';
import { rawFetch, writeEndpointToken } from './proxy';
import { enableNavigationGesture$ } from './web-navigation-control';

bindNativeDBApis(NbStoreNativeDBApis);
installMobileSecureApis();
const mobileApp = {
  getInfo: CapacitorApp.getInfo,
  updates:
    BUILD_CONFIG.mobileUpdateChannel === 'stable'
      ? createMobileUpdates(rawFetch)
      : null,
};

const storeManagerClient = createStoreManagerClient();
setTelemetryTransport(storeManagerClient.telemetry);
window.addEventListener('beforeunload', () => {
  storeManagerClient.dispose();
});

const future = {
  v7_startTransition: true,
} as const;

const framework = new Framework();
configureCommonModules(framework);
configureBrowserWorkbenchModule(framework);
configureLocalStorageStateStorageImpls(framework);
configureBrowserWorkspaceFlavours(framework);
configureMobileModules(framework);
framework.impl(NbstoreProvider, {
  openStore(key, options) {
    const { store, dispose } = storeManagerClient.open(key, options);
    return {
      store,
      dispose: () => {
        dispose();
      },
    };
  },
});
framework.impl(PopupWindowProvider, {
  open: (url: string) => {
    Browser.open({
      url,
      presentationStyle: 'popover',
    }).catch(console.error);
  },
});
framework.impl(ClientSchemeProvider, {
  getClientScheme() {
    return 'nota';
  },
});
framework.impl(VirtualKeyboardProvider, {
  // We dose not provide show and hide because:
  // - Keyboard.show() is not implemented
  // - Keyboard.hide() will blur the current editor
  onChange: callback => {
    let disposeRef = {
      dispose: () => {},
    };

    Promise.all([
      Keyboard.addListener('keyboardWillShow', info => {
        callback({
          visible: info.keyboardHeight !== 0,
          height: info.keyboardHeight,
        });
      }),
      Keyboard.addListener('keyboardWillHide', () => {
        callback({
          visible: false,
          height: 0,
        });
      }),
    ])
      .then(handlers => {
        disposeRef.dispose = () => {
          Promise.all(handlers.map(handler => handler.remove())).catch(
            console.error
          );
        };
      })
      .catch(console.error);

    return () => {
      disposeRef.dispose();
    };
  },
});
framework.impl(NavigationGestureProvider, {
  isEnabled: () => enableNavigationGesture$.value,
  enable: () => enableNavigationGesture$.next(true),
  disable: () => enableNavigationGesture$.next(false),
});
framework.impl(HapticProvider, {
  impact: options => Haptics.impact(options as any),
  vibrate: options => Haptics.vibrate(options as any),
  notification: options => Haptics.notification(options as any),
  selectionStart: () => Haptics.selectionStart(),
  selectionChanged: () => Haptics.selectionChanged(),
  selectionEnd: () => Haptics.selectionEnd(),
});
framework.scope(ServerScope).override(AuthProvider, resolver => {
  const serverService = resolver.get(ServerService);
  const endpoint = serverService.server.baseUrl;
  return {
    async signInMagicLink(email, linkToken, clientNonce) {
      const { token } = await Auth.signInMagicLink({
        endpoint,
        email,
        token: linkToken,
        clientNonce,
      });
      await writeEndpointToken(endpoint, token);
    },
    async signInOauth(code, state, _provider, clientNonce) {
      const { token } = await Auth.signInOauth({
        endpoint,
        code,
        state,
        clientNonce,
      });
      await writeEndpointToken(endpoint, token);
      return {};
    },
    async signInPassword(credential) {
      const { token } = await Auth.signInPassword({
        endpoint,
        ...credential,
      });
      await writeEndpointToken(endpoint, token);
    },
    async signOut() {
      await Auth.signOut({
        endpoint,
      });
    },
  };
});
framework.impl(AppleSignInProvider, {
  signInWithApple: options => Auth.signInWithApple(options),
});

const frameworkProvider = framework.provider();

// ------ some apis for native ------
(window as any).getCurrentServerBaseUrl = () => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  const currentServerId = globalContextService.globalContext.serverId.get();
  const serversService = frameworkProvider.get(ServersService);
  const defaultServerService = frameworkProvider.get(DefaultServerService);
  const currentServer =
    (currentServerId ? serversService.server$(currentServerId).value : null) ??
    defaultServerService.server;
  return currentServer.baseUrl;
};
(window as any).getCurrentI18nLocale = () => {
  return I18n.language;
};
(window as any).getAiButtonFeatureFlag = () => {
  const featureFlagService = frameworkProvider.get(FeatureFlagService);
  return featureFlagService.flags.enable_mobile_ai_button.value;
};
(window as any).getCurrentWorkspaceId = () => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  return globalContextService.globalContext.workspaceId.get();
};
(window as any).getCurrentDocId = () => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  return globalContextService.globalContext.docId.get();
};
(window as any).getCurrentUserIdentifier = () => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  const currentServerId = globalContextService.globalContext.serverId.get();
  const serversService = frameworkProvider.get(ServersService);
  const defaultServerService = frameworkProvider.get(DefaultServerService);
  const currentServer =
    (currentServerId ? serversService.server$(currentServerId).value : null) ??
    defaultServerService.server;
  return currentServer.account$.value?.id;
};
(window as any).getCurrentDocContentInMarkdown = async () => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  const currentWorkspaceId =
    globalContextService.globalContext.workspaceId.get();
  const currentDocId = globalContextService.globalContext.docId.get();
  const workspacesService = frameworkProvider.get(WorkspacesService);
  const workspaceRef = currentWorkspaceId
    ? workspacesService.openByWorkspaceId(currentWorkspaceId)
    : null;
  if (!workspaceRef) {
    return;
  }

  const { workspace, dispose: disposeWorkspace } = workspaceRef;

  const docsService = workspace.scope.get(DocsService);
  const docRef = currentDocId ? docsService.open(currentDocId) : null;
  if (!docRef) {
    return;
  }
  const { doc, release: disposeDoc } = docRef;

  try {
    const [
      { Container },
      { docLinkBaseURLMiddleware, MarkdownAdapter, titleMiddleware },
      { getStoreManager },
    ] = await Promise.all([
      import('@blocksuite/affine/global/di'),
      import('@blocksuite/affine/shared/adapters'),
      import('@nota/core/blocksuite/manager/store'),
    ]);
    const blockSuiteDoc = doc.blockSuiteDoc;

    const transformer = blockSuiteDoc.getTransformer([
      docLinkBaseURLMiddleware(blockSuiteDoc.workspace.id),
      titleMiddleware(blockSuiteDoc.workspace.meta.docMetas),
    ]);
    const snapshot = transformer.docToSnapshot(blockSuiteDoc);

    const container = new Container();
    getStoreManager()
      .config.init()
      .value.get('store')
      .forEach(ext => {
        ext.setup(container);
      });
    const provider = container.provider();

    const adapter = new MarkdownAdapter(transformer, provider);
    if (!snapshot) {
      return;
    }

    const markdownResult = await adapter.fromDocSnapshot({
      snapshot,
      assets: transformer.assetsManager,
    });
    return markdownResult.file;
  } finally {
    disposeDoc();
    disposeWorkspace();
  }
};
(window as any).createNewDocByMarkdownInCurrentWorkspace = async (
  markdown: string,
  title: string
) => {
  const globalContextService = frameworkProvider.get(GlobalContextService);
  const currentWorkspaceId =
    globalContextService.globalContext.workspaceId.get();
  const workspacesService = frameworkProvider.get(WorkspacesService);
  const workspaceRef = currentWorkspaceId
    ? workspacesService.openByWorkspaceId(currentWorkspaceId)
    : null;

  try {
    const workspace = workspaceRef?.workspace;
    if (!workspace) {
      return;
    }

    const workbench = workspace.scope.get(WorkbenchService).workbench;
    await workspace.engine.doc.waitForDocReady(workspace.id); // wait for root doc ready
    const [{ MarkdownTransformer }, { getStoreManager }] = await Promise.all([
      import(
        /* webpackExports: ["MarkdownTransformer"] */
        '@blocksuite/affine/widgets/linked-doc'
      ),
      import('@nota/core/blocksuite/manager/store'),
    ]);
    const docId = await MarkdownTransformer.importMarkdownToDoc({
      collection: workspace.docCollection,
      schema: getAFFiNEWorkspaceSchema(),
      markdown,
      extensions: getStoreManager().config.init().value.get('store'),
    });
    const docsService = workspace.scope.get(DocsService);
    if (docId) {
      // only support page mode for now
      await docsService.changeDocTitle(docId, title);
      docsService.list.setPrimaryMode(docId, 'page');
      workbench.openDoc(docId);
      return docId;
    } else {
      throw new Error('Failed to import doc');
    }
  } finally {
    workspaceRef?.dispose();
  }
};

// setup application lifecycle events, and emit application start event
window.addEventListener('focus', () => {
  frameworkProvider.get(LifecycleService).applicationFocus();
});
frameworkProvider.get(LifecycleService).applicationStart();

function handleOpenAppUrl(url: string) {
  // try to close browser if it's open
  Browser.close().catch(e => console.error('Failed to close browser', e));

  if (
    frameworkProvider.get(NotaSyncService).handleMobileCallback(url) ||
    frameworkProvider.get(GoogleAuthService).handleCallbackUrl(url)
  ) {
    return;
  }

  const urlObj = new URL(url);

  if (urlObj.hostname === 'authentication') {
    const method = urlObj.searchParams.get('method');
    const payload = JSON.parse(urlObj.searchParams.get('payload') ?? 'false');
    const serverBaseUrl = urlObj.searchParams.get('server');

    if (
      !method ||
      (method !== 'magic-link' && method !== 'oauth') ||
      !payload
    ) {
      console.error('Invalid authentication url', url);
      return;
    }

    let authService = frameworkProvider
      .get(DefaultServerService)
      .server.scope.get(AuthService);

    if (serverBaseUrl) {
      const serversService = frameworkProvider.get(ServersService);
      const server = serversService.getServerByBaseUrl(serverBaseUrl);
      if (server) {
        authService = server.scope.get(AuthService);
      }
    }

    if (method === 'oauth') {
      authService
        .signInOauth(payload.code, payload.state, payload.provider)
        .catch(console.error);
    } else if (method === 'magic-link') {
      authService
        .signInMagicLink(payload.email, payload.token)
        .catch(console.error);
    }
  }
}

CapacitorApp.addListener('appUrlOpen', ({ url }) => {
  handleOpenAppUrl(url);
}).catch(e => {
  console.error(e);
});

CapacitorApp.getLaunchUrl()
  .then(result => {
    if (result?.url) {
      handleOpenAppUrl(result.url);
    }
  })
  .catch(e => {
    console.error(e);
  });

const KeyboardThemeProvider = () => {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    Keyboard.setStyle({
      style:
        resolvedTheme === 'dark'
          ? KeyboardStyle.Dark
          : resolvedTheme === 'light'
            ? KeyboardStyle.Light
            : KeyboardStyle.Default,
    }).catch(e => {
      console.error(`Failed to set keyboard style: ${e}`);
    });
  }, [resolvedTheme]);

  return null;
};

export function App() {
  return (
    <MobileAppContext.Provider value={mobileApp}>
      <Suspense>
        <FrameworkRoot framework={frameworkProvider}>
          <I18nProvider>
            <AffineContext store={getCurrentStore()}>
              <KeyboardThemeProvider />
              <ModalConfigProvider>
                <BlocksuiteMenuConfigProvider>
                  <RouterProvider
                    fallbackElement={<AppFallback />}
                    router={router}
                    future={future}
                  />
                </BlocksuiteMenuConfigProvider>
              </ModalConfigProvider>
            </AffineContext>
          </I18nProvider>
        </FrameworkRoot>
      </Suspense>
    </MobileAppContext.Provider>
  );
}

function createStoreManagerClient() {
  const worker = getOrCreateNbstoreWorker();
  const { port1: nativeDBApiChannelServer, port2: nativeDBApiChannelClient } =
    new MessageChannel();
  AsyncCall<typeof NbStoreNativeDBApis>(NbStoreNativeDBApis, {
    channel: {
      on(listener) {
        const f = (e: MessageEvent<any>) => {
          listener(e.data);
        };
        nativeDBApiChannelServer.addEventListener('message', f);
        return () => {
          nativeDBApiChannelServer.removeEventListener('message', f);
        };
      },
      send(data) {
        const transfers = collectTransferables(data);
        if (transfers.length > 0) {
          nativeDBApiChannelServer.postMessage(data, transfers);
        } else {
          nativeDBApiChannelServer.postMessage(data);
        }
      },
    },
    log: false,
  });
  nativeDBApiChannelServer.start();
  worker.postMessage(
    {
      type: 'native-db-api-channel',
      methods: Object.keys(NbStoreNativeDBApis),
      port: nativeDBApiChannelClient,
    },
    [nativeDBApiChannelClient]
  );
  return new StoreManagerClient(new OpClient(worker));
}
