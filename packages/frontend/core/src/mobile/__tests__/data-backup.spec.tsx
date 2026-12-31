// @vitest-environment happy-dom
import { notify } from '@nota/component';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { DataBackupSettingGroup } from '../dialogs/setting/data-backup';

const { workspace, can, exportDocs } = vi.hoisted(() => {
  const docMetas = [
    { id: 'open', title: 'Open' },
    { id: 'trash', title: 'Trash', trash: true },
    { id: 'cold', title: 'Research' },
  ];
  return {
    workspace: {
      docCollection: {
        meta: {
          docMetas,
          getDocMeta: vi.fn((id: string) =>
            docMetas.find(meta => meta.id === id)
          ),
        },
      },
      docs: { open: vi.fn() },
      engine: { doc: { waitForDocLoaded: vi.fn() } },
    },
    can: vi.fn(),
    exportDocs: vi.fn(),
  };
});

vi.mock('@nota/infra', () => ({
  useServiceOptional: (service: unknown) => service,
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: { workspace },
  getAFFiNEWorkspaceSchema: () => ({}),
}));
vi.mock('@nota/core/modules/permissions', () => ({ GuardService: { can } }));
vi.mock('@blocksuite/affine/widgets/linked-doc', () => ({
  ZipTransformer: { exportDocs },
}));
vi.mock('@nota/component', () => ({
  Button: ({ children, disabled, onClick }: ComponentProps<'button'>) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  notify: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../dialogs/setting/group', () => ({
  SettingGroup: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../dialogs/setting/row.layout', () => ({
  RowLayout: ({ children }: { children: ReactNode }) => children,
}));

const open = { id: 'open', root: {} };
const cold = { id: 'cold', root: null as object | null };
const releaseOpen = vi.fn();
const releaseCold = vi.fn();
const { waitForDocLoaded } = workspace.engine.doc;

beforeEach(() => {
  cold.root = null;
  can.mockResolvedValue(true);
  workspace.docs.open.mockImplementation(id => ({
    doc: { id, blockSuiteDoc: id === 'open' ? open : cold },
    release: id === 'open' ? releaseOpen : releaseCold,
  }));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function startExport() {
  const view = render(<DataBackupSettingGroup />);
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  return view;
}

test('waits for unopened pages and holds all active pages until the ZIP is saved', async () => {
  const load = Promise.withResolvers<void>();
  const save = Promise.withResolvers<void>();
  waitForDocLoaded.mockImplementation(async id => {
    if (id === 'cold') {
      await load.promise;
      cold.root = {};
    }
  });
  exportDocs.mockReturnValue(save.promise);
  startExport();
  await waitFor(() => expect(waitForDocLoaded).toHaveBeenCalledTimes(2));
  expect(exportDocs).not.toHaveBeenCalled();
  load.resolve();
  await waitFor(() => expect(exportDocs).toHaveBeenCalledOnce());
  expect(workspace.docs.open.mock.calls).toEqual([['open'], ['cold']]);
  expect(exportDocs.mock.calls[0][2]).toEqual([open, cold]);
  expect(releaseOpen).not.toHaveBeenCalled();
  expect(releaseCold).not.toHaveBeenCalled();
  save.resolve();
  await waitFor(() =>
    expect(notify.success).toHaveBeenCalledWith({ title: 'Exported 2 pages' })
  );
  expect(releaseOpen).toHaveBeenCalledOnce();
  expect(releaseCold).toHaveBeenCalledOnce();
});

test.each([
  'missing root',
  'load error',
  'denied access',
  'removed during load',
])(
  'reports %s and releases open pages without saving a partial ZIP',
  async failure => {
    if (failure === 'load error') {
      waitForDocLoaded
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Read failed'));
    }
    if (failure === 'denied access')
      can.mockImplementation(async (_, id) => id !== 'cold');
    if (failure === 'removed during load') {
      waitForDocLoaded.mockImplementation(async id => {
        if (id === 'cold') {
          cold.root = {};
          workspace.docCollection.meta.getDocMeta.mockReturnValueOnce(
            undefined
          );
        }
      });
    }
    startExport();
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith({
        title: 'Workspace export failed',
        message: expect.stringMatching(/page|Research/i),
      })
    );
    expect(exportDocs).not.toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
    expect(releaseOpen).toHaveBeenCalledOnce();
    expect(releaseCold).toHaveBeenCalledTimes(
      failure === 'denied access' ? 0 : 1
    );
  }
);

test('closing settings during a load cancels the backup and releases the page', async () => {
  waitForDocLoaded.mockImplementation(
    (_: string, signal: AbortSignal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      })
  );
  const view = startExport();
  await waitFor(() => expect(waitForDocLoaded).toHaveBeenCalledOnce());
  view.unmount();
  await waitFor(() => expect(releaseOpen).toHaveBeenCalledOnce());
  expect(exportDocs).not.toHaveBeenCalled();
  expect(notify.error).not.toHaveBeenCalled();
});
