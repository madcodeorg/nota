// @vitest-environment happy-dom
import type { Workspace } from '@nota/core/modules/workspace';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { useEnableCloud } from './use-enable-cloud';

/* eslint-disable rxjs/finnish -- Match the service properties in these test doubles. */
const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  error: vi.fn(),
  jump: vi.fn(),
  copy: vi.fn().mockResolvedValue({ id: 'drive-copy' }),
  google: {
    connect: vi.fn(),
    session: {
      status$: { value: 'disconnected' },
      userInfo$: { value: null as { sub: string } | null },
    },
  },
}));
/* eslint-enable rxjs/finnish */

vi.mock('@nota/component', () => ({
  notify: { error: mocks.error },
  useConfirmModal: () => ({
    openConfirmModal: mocks.open,
    closeConfirmModal: mocks.close,
  }),
}));
vi.mock('@nota/core/modules/google-auth', () => ({
  GoogleAuthService: mocks.google,
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspacesService: { transformLocalToCloud: mocks.copy },
}));
vi.mock('@nota/i18n', () => ({
  useI18n: () => ({
    'com.affine.enableAffineCloudModal.button.cancel': () => 'Cancel',
  }),
}));
vi.mock('@nota/infra', () => ({
  useService: (service: unknown) => service,
  useLiveData: (data: { value: unknown }) => data.value,
}));
vi.mock('../use-navigate-helper', () => ({
  useNavigateHelper: () => ({ jumpToPage: mocks.jump }),
}));

const workspace = { id: 'local-workspace' } as Workspace;
const connect = () => {
  mocks.google.session.status$.value = 'connected';
  mocks.google.session.userInfo$.value = { sub: 'drive-owner' };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.google.session.status$.value = 'disconnected';
  mocks.google.session.userInfo$.value = null;
  mocks.google.connect.mockImplementation(async () => connect());
});
afterEach(cleanup);

test.each([true, false])(
  'backs up with Drive and returns to the page (already connected: %s)',
  async connected => {
    if (connected) connect();
    const { result } = renderHook(useEnableCloud);
    const onFinished = vi.fn();
    result.current(workspace, { openPageId: 'note', onFinished });
    expect(mocks.google.connect).not.toHaveBeenCalled();
    await mocks.open.mock.calls[0][0].onConfirm();
    expect(mocks.google.connect).toHaveBeenCalledTimes(connected ? 0 : 1);
    expect(mocks.copy).toHaveBeenCalledWith(workspace, null, 'google-drive');
    expect(mocks.jump).toHaveBeenCalledWith('drive-copy', 'note');
    expect(onFinished).toHaveBeenCalledOnce();
  }
);

test('closing backup while Google is connecting prevents a late workspace copy', async () => {
  const { result } = renderHook(useEnableCloud);
  result.current(workspace);
  const modal = mocks.open.mock.calls[0][0];
  const pending = modal.onConfirm();
  modal.onOpenChange(false);
  await pending;
  expect(mocks.copy).not.toHaveBeenCalled();
  expect(mocks.jump).not.toHaveBeenCalled();
});

test('does not copy a workspace if Drive access fails', async () => {
  mocks.google.connect.mockRejectedValueOnce(new Error('Connection failed'));
  const { result } = renderHook(useEnableCloud);
  result.current(workspace);
  await mocks.open.mock.calls[0][0].onConfirm();
  expect(mocks.error).toHaveBeenCalledOnce();
  expect(mocks.copy).not.toHaveBeenCalled();
});
