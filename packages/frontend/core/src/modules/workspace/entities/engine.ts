import { Entity } from '@nota/infra';
import type {
  StoreClient,
  WorkerInitOptions,
} from '@nota/nbstore/worker/client';

import type { FeatureFlagService } from '../../feature-flag';
import { GoogleAuthService } from '../../google-auth';
import { NotaSyncService } from '../../nota-sync';
import type { NbstoreService } from '../../storage';
import {
  getGoogleDriveWorkspaceKey,
  getGoogleDriveWorkspaceOwner,
  isGoogleDriveWorkspaceSyncPaused,
} from '../../workspace-engine/impls/google-drive';
import { encryptedDriveId } from '../../workspace-engine/impls/google-drive-keys';
import {
  getNotaSyncWorkspaceAccess,
  getNotaSyncWorkspaceBlobMode,
  isNotaSyncWorkspacePaused,
  NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL,
} from '../../workspace-engine/impls/nota-sync';
import { WorkspaceEngineBeforeStart } from '../events';
import { isServerBackedWorkspaceFlavour } from '../metadata';
import type { WorkspaceService } from '../services/workspace';

export class WorkspaceEngine extends Entity<{
  isSharedMode?: boolean;
  engineWorkerInitOptions: WorkerInitOptions;
}> {
  client?: StoreClient;
  started = false;

  constructor(
    private readonly workspaceService: WorkspaceService,
    private readonly nbstoreService: NbstoreService,
    private readonly featureFlagService: FeatureFlagService
  ) {
    super();
  }

  get doc() {
    if (!this.client) {
      throw new Error('Engine is not initialized');
    }
    return this.client.docFrontend;
  }

  get blob() {
    if (!this.client) {
      throw new Error('Engine is not initialized');
    }
    return this.client.blobFrontend;
  }

  get indexer() {
    if (!this.client) {
      throw new Error('Engine is not initialized');
    }
    return this.client.indexerFrontend;
  }

  get awareness() {
    if (!this.client) {
      throw new Error('Engine is not initialized');
    }
    return this.client.awarenessFrontend;
  }

  private bindGoogleDriveSession(store: StoreClient) {
    const session = this.framework.get(GoogleAuthService).session;
    const workspaceId = this.workspaceService.workspace.id;

    let disposed = false;
    let generation = 0;
    const publish = async (forceRefresh = false) => {
      const current = ++generation;
      const owner = getGoogleDriveWorkspaceOwner(workspaceId);
      const user = session.userInfo$.value;
      const allowed =
        user?.sub === owner && !isGoogleDriveWorkspaceSyncPaused(workspaceId);
      // Clear old worker credentials before asynchronous refresh/account replacement.
      const encrypted = encryptedDriveId.test(workspaceId);
      if (!allowed || !owner) {
        await Promise.all([
          store.setGoogleDriveTokens(null),
          encrypted &&
            store.setNotaSyncCredentials({
              accessToken: null,
              workspaceKey: null,
            }),
        ]);
        return;
      }
      if (encrypted) {
        const workspaceKey = await getGoogleDriveWorkspaceKey(
          workspaceId,
          owner
        ).catch(() => null);
        if (disposed || current !== generation) return;
        // The worker shares its key setter with encrypted Drive attachments.
        // No Nota credentials are needed for standalone Google Drive.
        await store.setNotaSyncCredentials({ accessToken: null, workspaceKey });
        if (disposed || current !== generation) return;
        if (!workspaceKey) {
          await store.setGoogleDriveTokens(null);
          return;
        }
      }
      const accessToken = await session.getAccessToken(forceRefresh);
      if (disposed || current !== generation) return;
      const tokens = session.getTokensSnapshot();
      const currentUser = session.userInfo$.value;
      await store.setGoogleDriveTokens(
        accessToken && tokens && currentUser?.sub === owner
          ? {
              accessToken,
              expiresAt: tokens.expiresAt,
              accountId: owner,
            }
          : null,
        owner
      );
    };
    const update = () =>
      void publish().catch(error =>
        console.error('Unable to refresh Drive sync credentials', error)
      );
    const subscriptions = [
      session.status$.subscribe(update),
      session.userInfo$.subscribe(update),
    ];
    let lastRefresh = 0;
    subscriptions.push(
      store.googleDriveAuthRequired$().subscribe(() => {
        if (Date.now() - lastRefresh < 30000) return;
        lastRefresh = Date.now();
        void publish(true).catch(error =>
          console.error('Unable to refresh Drive sync authorization', error)
        );
      })
    );
    const timer = setInterval(update, 30000);
    const channel = new BroadcastChannel('nota-google-drive-workspace-changed');
    channel.addEventListener('message', update);
    this.disposables.push(() => {
      disposed = true;
      generation++;
      clearInterval(timer);
      channel.close();
      subscriptions.forEach(subscription => subscription.unsubscribe());
    });
  }

  private bindNotaSyncSession(store: StoreClient) {
    const notaSync = this.framework.get(NotaSyncService);
    const workspaceId = this.workspaceService.workspace.id;

    const canSync = () =>
      getNotaSyncWorkspaceAccess(workspaceId, notaSync.user$.value?.id) ===
        'owned' && !isNotaSyncWorkspacePaused(workspaceId);
    let disposed = false;
    const publish = async () => {
      if (disposed) return;
      const creds = canSync()
        ? notaSync.getCredentialsForWorkspace(workspaceId)
        : {
            serverBaseUrl: notaSync.serverUrl$.value,
            accessToken: null,
            workspaceKey: null,
          };
      await store.setNotaSyncCredentials(creds);
    };

    const update = () => {
      void publish().catch(error =>
        console.error('Unable to update Nota Sync credentials', error)
      );
    };

    const subscriptions = [
      notaSync.user$.subscribe(update),
      notaSync.status$.subscribe(update),
      notaSync.keyVersion$.subscribe(update),
      notaSync.quota$.subscribe(update),
      notaSync.serverUrl$.subscribe(update),
      store.notaSyncAuthRequired$().subscribe(() => {
        if (!canSync()) return;
        void notaSync.handleUnauthorized().catch(() => undefined);
      }),
    ];

    const channel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL)
        : null;
    channel?.addEventListener('message', update);

    // If this E2EE workspace stores encrypted attachments in Google Drive, bind Drive tokens too.
    if (getNotaSyncWorkspaceBlobMode(workspaceId) === 'google-drive') {
      const googleSession = this.framework.get(GoogleAuthService).session;
      let driveGeneration = 0;
      let driveAccount = googleSession.userInfo$.value?.sub;
      const publishDrive = async (forceRefresh = false) => {
        if (disposed) return;
        const generation = ++driveGeneration;
        const accountId = googleSession.userInfo$.value?.sub;
        const accountChanged = driveAccount !== accountId;
        driveAccount = accountId;
        if (!canSync() || !accountId) {
          await store.setGoogleDriveTokens(null);
          return;
        }
        // Drop the old owner's credentials before waiting for a new token.
        if (accountChanged) {
          await store.setGoogleDriveTokens(null);
          if (disposed || generation !== driveGeneration) return;
        }
        const accessToken = await googleSession.getAccessToken(forceRefresh);
        if (
          disposed ||
          generation !== driveGeneration ||
          googleSession.userInfo$.value?.sub !== accountId
        )
          return;
        const tokens = googleSession.getTokensSnapshot();
        await store.setGoogleDriveTokens(
          canSync() && accessToken && tokens?.accessToken === accessToken
            ? {
                accessToken,
                expiresAt: tokens.expiresAt,
                accountId,
              }
            : null,
          accountId
        );
      };
      const updateDrive = () =>
        void publishDrive().catch(err =>
          console.error('Unable to refresh Drive blob tokens', err)
        );
      subscriptions.push(
        notaSync.user$.subscribe(updateDrive),
        googleSession.status$.subscribe(updateDrive),
        googleSession.userInfo$.subscribe(updateDrive),
        store.googleDriveAuthRequired$().subscribe(() => {
          void publishDrive(true).catch(() => undefined);
        })
      );
      channel?.addEventListener('message', updateDrive);
    }

    this.disposables.push(() => {
      disposed = true;
      channel?.close();
      subscriptions.forEach(subscription => subscription.unsubscribe());
    });
  }

  start() {
    if (this.started) {
      throw new Error('Engine is already started');
    }
    this.started = true;

    const { store, dispose } = this.nbstoreService.openStore(
      (this.props.isSharedMode ? 'shared:' : '') +
        `workspace:${this.workspaceService.workspace.flavour}:${this.workspaceService.workspace.id}`,
      this.props.engineWorkerInitOptions
    );
    if (
      this.featureFlagService.flags.enable_battery_save_mode.value &&
      isServerBackedWorkspaceFlavour(this.workspaceService.workspace.flavour)
    ) {
      store.enableBatterySaveMode().catch(err => {
        console.error('error enabling battery save mode', err);
      });
    }
    this.client = store;
    if (this.workspaceService.workspace.flavour === 'google-drive')
      this.bindGoogleDriveSession(store);
    if (this.workspaceService.workspace.flavour === 'nota-sync')
      this.bindNotaSyncSession(store);
    this.disposables.push(dispose);
    this.eventBus.emit(WorkspaceEngineBeforeStart, this);

    const rootDoc = this.workspaceService.workspace.docCollection.doc;
    // priority load root doc
    this.doc.addPriority(rootDoc.guid, 100);
    this.indexer.addPriority(rootDoc.guid, 100);
    this.doc.start();
    this.disposables.push(() => this.doc.stop());

    // fully migrate blobs from v1 to v2, its won't do anything if v1 storage is not exist
    store.blobFrontend.fullDownload('v1').catch(() => {
      // Retry any missing legacy files on the next workspace start.
    });
  }
}
