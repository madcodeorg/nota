/** @vitest-environment happy-dom */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  workspace: {} as any,
  openDoc: vi.fn(),
  openDialog: vi.fn(),
  importFile: vi.fn(),
  readable: vi.fn(),
  page: vi.fn(),
  snapshot: vi.fn(),
  count: vi.fn(),
  releases: [] as ReturnType<typeof vi.fn>[],
}));
vi.mock('@nota/track', () => ({ countFeature: mocks.count }));
vi.mock('@nota/infra', () => ({
  useService: (service: { name: string }) =>
    service.name === 'WorkspaceService'
      ? { workspace: mocks.workspace }
      : service.name === 'DocsService'
        ? { open: mocks.openDoc }
        : { open: mocks.openDialog },
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
  isUserOwnedWorkspaceFlavour: (flavour: string) => flavour === 'local',
}));
vi.mock('@nota/core/modules/workspace/global-schema', () => ({
  getAFFiNEWorkspaceSchema: () => ({}),
}));
vi.mock('@nota/core/modules/doc', () => ({
  DocsService: class DocsService {},
}));
vi.mock('@nota/core/modules/dialogs', () => ({
  WorkspaceDialogService: class WorkspaceDialogService {},
}));
vi.mock('@nota/core/components/hooks/nota/use-export-page', () => ({
  exportReadablePages: mocks.readable,
  exportPageData: mocks.page,
}));
vi.mock('@blocksuite/affine/widgets/linked-doc', () => ({
  ZipTransformer: { exportDocs: mocks.snapshot },
}));
vi.mock('../import', () => ({
  ImportDialog: ({
    renderTrigger,
  }: {
    renderTrigger: (start: typeof mocks.importFile) => ReactNode;
  }) => renderTrigger(mocks.importFile),
}));
vi.mock('@nota/component/ui/modal', () => ({
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { DataToolsDialog, DataToolsPanel } from './index';

function exportNotes(format: string) {
  fireEvent.change(screen.getByLabelText('Format'), {
    target: { value: format },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
}

describe('workspace readable export controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.releases = [];
    mocks.workspace = {
      flavour: 'local',
      docCollection: {
        meta: {
          docMetas: [
            { id: 'a', title: 'A' },
            { id: 'b', title: 'B' },
            { id: 'trash', trash: true },
          ],
        },
      },
      engine: {
        doc: {
          waitForDocLoaded: vi.fn().mockResolvedValue(undefined),
          waitForUpdated: vi.fn().mockResolvedValue(undefined),
        },
      },
    };
    mocks.openDoc.mockImplementation(id => {
      const release = vi.fn();
      mocks.releases.push(release);
      return { doc: { blockSuiteDoc: { id } }, release };
    });
    mocks.readable.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  test('exports a Nota snapshot of active notes by default', async () => {
    render(<DataToolsPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await screen.findByText('Exported 2 pages.');
    expect(mocks.snapshot).toHaveBeenCalledExactlyOnceWith(
      mocks.workspace.docCollection,
      expect.anything(),
      [{ id: 'a' }, { id: 'b' }],
      expect.any(AbortSignal)
    );
  });

  test('a dismissed native save dialog shows cancellation and allows retry', async () => {
    mocks.snapshot.mockRejectedValueOnce(
      new DOMException('Dismissed', 'AbortError')
    );
    render(<DataToolsPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await screen.findByText('Export cancelled.');
    expect(mocks.count).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await screen.findByText('Exported 2 pages.');
    expect(mocks.count).toHaveBeenCalledExactlyOnceWith('export_completed');
  });

  test('switches direction in Settings and sends the selected source directly to the importer', async () => {
    render(<DataToolsPanel />);
    expect(screen.getByDisplayValue('All active notes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import options' }));
    fireEvent.change(await screen.findByLabelText('Source'), {
      target: { value: 'obsidian' },
    });
    expect(mocks.importFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder' }));
    expect(mocks.importFile).toHaveBeenCalledExactlyOnceWith('obsidian');
    expect(mocks.openDialog).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Export options' }));
    expect(screen.getByDisplayValue('Nota snapshot')).toBeTruthy();
  });

  test('opens the All Notes import action on the source picker', async () => {
    render(<DataToolsDialog close={vi.fn()} />);
    expect(await screen.findByLabelText('Source')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose files' }));
    expect(mocks.importFile).toHaveBeenCalledExactlyOnceWith('markdown');
  });

  test('exports only selected databases and resets CSV for the whole workspace', async () => {
    render(<DataToolsPanel />);
    const scope = screen.getByLabelText('Include');
    expect(screen.queryByText('CSV · Databases')).toBeNull();
    fireEvent.change(scope, { target: { value: 'pages' } });
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Export' }).disabled
    ).toBe(true);
    mocks.openDialog.mockImplementationOnce((_name, _props, done) =>
      done(['b'])
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose notes (0)' }));
    expect(mocks.openDialog).toHaveBeenCalledWith(
      'doc-selector',
      { init: [] },
      expect.any(Function)
    );
    exportNotes('csv');
    await screen.findByText('Exported 1 page.');
    expect(mocks.page).toHaveBeenCalledExactlyOnceWith(
      { id: 'b' },
      'csv',
      expect.any(AbortSignal)
    );
    fireEvent.change(scope, { target: { value: 'workspace' } });
    expect(screen.queryByText('CSV · Databases')).toBeNull();
    expect(screen.getByDisplayValue('Nota snapshot')).toBeTruthy();
    expect(screen.queryByText('Exported 1 page.')).toBeNull();
  });

  test('keeps import available without exposing export in a team workspace', async () => {
    mocks.workspace.flavour = 'cloud';
    render(<DataToolsPanel />);
    expect(await screen.findByLabelText('Source')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Export options' })).toBeNull();
  });
  test.each(['Markdown', 'HTML'])(
    'exports %s workspace pages with one grouped request and releases documents',
    async label => {
      render(<DataToolsPanel />);
      exportNotes(label.toLowerCase());
      await waitFor(() => expect(mocks.readable).toHaveBeenCalledOnce());
      expect(mocks.readable.mock.calls[0][0]).toEqual([
        { id: 'a' },
        { id: 'b' },
      ]);
      expect(mocks.readable.mock.calls[0][1]).toBe(label.toLowerCase());
      expect(mocks.page).not.toHaveBeenCalled();
      await screen.findByText('Exported 2 pages.');
      expect(
        mocks.releases.every(release => release.mock.calls.length === 1)
      ).toBe(true);
    }
  );
  test('selected page scope only prepares the supplied page and shows actionable failures', async () => {
    mocks.readable.mockRejectedValue(
      new Error('A required local attachment is unavailable.')
    );
    render(<DataToolsDialog close={vi.fn()} docIds={['b']} />);
    expect(await screen.findByLabelText('Source')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Export options' }));
    expect(screen.getByDisplayValue('Selected notes')).toBeTruthy();
    exportNotes('markdown');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'required local attachment'
    );
    expect(mocks.openDoc).toHaveBeenCalledExactlyOnceWith('b');
    expect(mocks.releases[0]).toHaveBeenCalledOnce();
  });
  test('cancel stops the grouped request, releases open pages and permits another export', async () => {
    mocks.readable.mockImplementation(
      (_pages, _format, signal: AbortSignal) =>
        new Promise<void>((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
        )
    );
    render(<DataToolsPanel />);
    exportNotes('html');
    await waitFor(() => expect(mocks.readable).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }));
    await screen.findByText('Export cancelled.');
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
          .disabled
      ).toBe(false)
    );
    expect((mocks.readable.mock.calls[0][2] as AbortSignal).aborted).toBe(true);
    expect(
      mocks.releases.every(release => release.mock.calls.length === 1)
    ).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
