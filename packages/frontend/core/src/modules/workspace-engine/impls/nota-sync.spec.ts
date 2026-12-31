/** @vitest-environment happy-dom */

import { Framework, type FrameworkProvider, LiveData } from '@nota/infra';
import { NEVER } from 'rxjs';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { syncWorkspaceAfterSignIn } from '../../../components/sign-in/sync-workspace';
import { GoogleAuthService } from '../../google-auth';
import { type NotaSyncRemoteWorkspace, NotaSyncService } from '../../nota-sync';
import { WorkspaceEngine } from '../../workspace/entities/engine';
import { WorkspaceList } from '../../workspace/entities/list';
import type { Workspace } from '../../workspace/entities/workspace';
import type { WorkspaceFlavourProvider } from '../../workspace/providers/flavour';
import { WorkspaceFlavoursService } from '../../workspace/services/flavours';
import { WorkspaceListService } from '../../workspace/services/list';
import { WorkspaceProfileService } from '../../workspace/services/profile';
import { WorkspaceRepositoryService } from '../../workspace/services/repo';
import type { WorkspaceTransformService } from '../../workspace/services/transform';
import {
  NotaSyncWorkspaceFlavourProvider,
  registerNotaSyncWorkspaces,
  setNotaSyncWorkspacePaused,
} from './nota-sync';

const metadata = { id: 'private', flavour: 'nota-sync' };
const remote: NotaSyncRemoteWorkspace = {
  id: metadata.id,
  blobStorageMode: 'nota-s3',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  wrappedWorkspaceKey: {
    version: 1,
    keyVersion: 1,
    ivBase64: '',
    ciphertextBase64: '',
  },
};

function setup(user: { id: string } | null, ready = Promise.resolve()) {
  const sync = {
    user$: new LiveData(user),
    ready,
    remoteWorkspaces$: new LiveData<NotaSyncRemoteWorkspace[]>([]),
    getAccessToken: vi.fn<() => string | null>(() => null),
    refreshRemoteWorkspaces: vi.fn<() => Promise<NotaSyncRemoteWorkspace[]>>(),
    serverUrl$: new LiveData('https://example.com'),
    getCredentialsForWorkspace: () => ({
      accessToken: null,
      workspaceKey: null,
    }),
  };
  const google = {
    session: { getTokensSnapshot: () => null, userInfo$: new LiveData(null) },
  };
  const provider = new NotaSyncWorkspaceFlavourProvider({
    get: (service: unknown) => (service === NotaSyncService ? sync : google),
  } as FrameworkProvider);
  const framework = new Framework();
  framework
    .service(
      WorkspaceFlavoursService,
      () =>
        new WorkspaceFlavoursService([
          {
            workspaceFlavours$: new LiveData<WorkspaceFlavourProvider[]>([
              provider,
            ]),
          },
        ])
    )
    .service(WorkspaceListService)
    .entity(WorkspaceList, [WorkspaceFlavoursService])
    .service(WorkspaceProfileService)
    .service(WorkspaceRepositoryService, [
      WorkspaceFlavoursService,
      WorkspaceProfileService,
      WorkspaceListService,
    ]);
  const services = framework.provider();
  const list = services.get(WorkspaceListService).list;
  const subscription = list.workspaces$.subscribe();
  const repository = services.get(WorkspaceRepositoryService);
  return {
    provider,
    sync,
    list,
    repository,
    [Symbol.dispose]() {
      subscription.unsubscribe();
      provider.dispose();
    },
  };
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

test('a late Drive refresh cannot publish the replacement account token for the previous owner', async () => {
  registerNotaSyncWorkspaces('owner', [
    { ...remote, blobStorageMode: 'google-drive' },
  ]);
  const pending = Promise.withResolvers<string>();
  const userInfo$ = new LiveData({ sub: 'A' });
  const session = {
    userInfo$,
    status$: NEVER,
    getAccessToken: vi.fn(() => pending.promise),
    getTokensSnapshot: () => ({ accessToken: 'token-B', expiresAt: 123 }),
  };
  const sync = {
    user$: new LiveData({ id: 'owner' }),
    status$: NEVER,
    keyVersion$: NEVER,
    quota$: NEVER,
    serverUrl$: NEVER,
    getCredentialsForWorkspace: () => ({}),
  };
  class StoreStub {
    googleDriveAuthRequired$() {
      return NEVER;
    }
    notaSyncAuthRequired$() {
      return NEVER;
    }
    setGoogleDriveTokens = vi.fn().mockResolvedValue(undefined);
    setNotaSyncCredentials = vi.fn().mockResolvedValue(undefined);
    docFrontend = { addPriority: vi.fn(), start: vi.fn(), stop: vi.fn() };
    indexerFrontend = { addPriority: vi.fn() };
    blobFrontend = { fullDownload: vi.fn().mockResolvedValue(undefined) };
  }
  const store = new StoreStub();
  const workspace = {
    ...metadata,
    docCollection: { doc: { guid: metadata.id } },
  };
  const framework = new Framework();
  framework
    .service(NotaSyncService, sync as unknown as NotaSyncService)
    .service(GoogleAuthService, { session } as unknown as GoogleAuthService)
    .entity(
      WorkspaceEngine,
      () =>
        new WorkspaceEngine(
          { workspace } as never,
          { openStore: () => ({ store, dispose: vi.fn() }) } as never,
          { flags: { enable_battery_save_mode: { value: false } } } as never
        )
    );
  using engine = framework.provider().createEntity(WorkspaceEngine, {
    engineWorkerInitOptions: { local: {}, remotes: {} },
  });
  engine.start();
  expect(session.getAccessToken).toHaveBeenCalled();
  session.getAccessToken.mockResolvedValue('token-B');
  userInfo$.next({ sub: 'B' });
  expect(store.setGoogleDriveTokens).toHaveBeenCalledExactlyOnceWith(null);
  pending.resolve('token-B');
  await pending.promise;
  await vi.waitFor(() =>
    expect(store.setGoogleDriveTokens).toHaveBeenCalledTimes(2)
  );
  expect(store.setGoogleDriveTokens.mock.calls).toEqual([
    [null],
    [{ accessToken: 'token-B', expiresAt: 123, accountId: 'B' }, 'B'],
  ]);
});

describe('Nota Sync cache ownership', () => {
  test('the same profile hides A on logout and empty B, then reopens A offline', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    registerNotaSyncWorkspaces('A', [remote]);
    using state = setup({ id: 'A' });
    const { list, sync, provider, repository } = state;
    expect(list.workspaces$.value).toEqual([metadata]);
    const workspace = { ...metadata, meta: metadata } as Workspace;
    repository.pool.put(metadata.id, workspace);
    expect(repository.openByWorkspaceId(metadata.id)?.workspace).toBe(
      workspace
    );
    const init = provider.getEngineWorkerInitOptions(metadata.id);
    for (const next of [null, { id: 'B' }]) {
      sync.user$.next(next);
      expect(list.workspaces$.value).toEqual([]);
      expect(repository.openByWorkspaceId(metadata.id)).toBeUndefined();
      expect(() => repository.open({ metadata })).toThrow(/current account/);
      expect(() =>
        repository.open({ metadata, isSharedMode: true }, init)
      ).toThrow(/current account/);
      expect(() => provider.getEngineWorkerInitOptions(metadata.id)).toThrow(
        /current account/
      );
      await expect(provider.getWorkspaceProfile(metadata.id)).rejects.toThrow(
        /current account/
      );
      await expect(
        provider.getWorkspaceBlob(metadata.id, 'image')
      ).rejects.toThrow(/current account/);
      await expect(provider.deleteWorkspace(metadata.id)).rejects.toThrow(
        /current account/
      );
    }
    const transformLocalToCloud = vi.fn();
    expect(
      await syncWorkspaceAfterSignIn(
        sync as unknown as NotaSyncService,
        workspace,
        { transformLocalToCloud } as unknown as WorkspaceTransformService,
        () => true
      )
    ).toBeUndefined();
    expect(transformLocalToCloud).not.toHaveBeenCalled();
    sync.user$.next({ id: 'A' });
    expect(list.workspaces$.value).toEqual([metadata]);
    expect(
      provider.getEngineWorkerInitOptions(metadata.id).local.doc?.opts
    ).toMatchObject(metadata);
  });

  test('a pending refresh for A cannot delay logout or finish a later session', async () => {
    using state = setup({ id: 'A' });
    const { sync, provider, list } = state;
    const first = Promise.withResolvers<NotaSyncRemoteWorkspace[]>();
    const second = Promise.withResolvers<NotaSyncRemoteWorkspace[]>();
    sync.getAccessToken.mockReturnValue('token');
    sync.refreshRemoteWorkspaces
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    provider.revalidate();
    expect(list.isRevalidating$.value).toBe(true);
    sync.user$.next(null);
    expect(list.isRevalidating$.value).toBe(false);
    sync.user$.next({ id: 'A' });
    provider.revalidate();
    first.resolve([remote]);
    await first.promise;
    expect(list.isRevalidating$.value).toBe(true);
    expect(() => provider.getEngineWorkerInitOptions(metadata.id)).toThrow(
      /current account/
    );
    second.resolve([]);
    await second.promise;
    expect(list.isRevalidating$.value).toBe(false);
    expect(list.workspaces$.value).toEqual([]);
  });

  test('an empty vault finishes startup without exposing the previous account', async () => {
    registerNotaSyncWorkspaces('A', [remote]);
    using state = setup(null);
    await state.sync.ready;
    expect(state.list.isRevalidating$.value).toBe(false);
    expect(state.list.workspaces$.value).toEqual([]);
    expect(state.repository.openByWorkspaceId(metadata.id)).toBeUndefined();
  });

  test('vault restoration exposes paused local notes before network completion', () => {
    registerNotaSyncWorkspaces('A', [remote]);
    setNotaSyncWorkspacePaused(metadata.id, true);
    using state = setup(null, new Promise<void>(() => {}));
    expect(state.list.isRevalidating$.value).toBe(true);
    expect(state.list.workspaces$.value).toEqual([]);
    state.sync.user$.next({ id: 'A' });
    expect(state.list.isRevalidating$.value).toBe(false);
    expect(state.list.workspaces$.value).toEqual([metadata]);
    const init = state.provider.getEngineWorkerInitOptions(metadata.id);
    expect(init.local.doc?.opts).toMatchObject(metadata);
    expect(init.remotes['nota-sync'].doc?.opts).toMatchObject({
      accessToken: null,
    });
  });

  test('only a matching authenticated list can claim a legacy ID and hidden workspaces stay hidden', async () => {
    localStorage.setItem(
      'nota-sync-workspaces:v1',
      JSON.stringify([metadata.id])
    );
    using state = setup({ id: 'A' });
    expect(state.list.workspaces$.value).toEqual([]);
    expect(() => state.repository.open({ metadata })).toThrow(
      /current account/
    );
    registerNotaSyncWorkspaces('A', [remote]);
    await vi.waitFor(() =>
      expect(state.list.workspaces$.value).toEqual([metadata])
    );
    state.sync.user$.next({ id: 'B' });
    expect(registerNotaSyncWorkspaces('B', [remote])).toEqual([]);
    expect(state.list.workspaces$.value).toEqual([]);
    state.sync.user$.next({ id: 'A' });
    await state.provider.deleteWorkspace(metadata.id);
    expect(registerNotaSyncWorkspaces('A', [remote])).toEqual([]);
    await vi.waitFor(() => expect(state.list.workspaces$.value).toEqual([]));
  });
});
