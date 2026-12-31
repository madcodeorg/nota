// @vitest-environment happy-dom
import type * as NotaInfra from '@nota/infra';
import { LiveData } from '@nota/infra';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { HomeLibrary } from './home-library';

const location$ = new LiveData({ pathname: '/home', search: '', hash: '' });
const createFolder = vi.fn();
const createTag = vi.fn();
const folder = {
  id: 'work',
  type$: new LiveData('folder'),
  name$: new LiveData('Work'),
  sortedChildren$: new LiveData([{ id: 'project' }]),
};
const services = {
  ViewService: { view: { location$, replace: location$.next.bind(location$) } },
  OrganizeService: {
    folderTree: {
      isLoading$: new LiveData(false),
      rootFolder: {
        sortedChildren$: new LiveData([
          { id: 'pinned', type$: new LiveData('doc') },
          folder,
        ]),
        createFolder,
        indexAt: () => 'first',
      },
    },
  },
  TagService: { tagList: { createTag }, randomTagColor: () => 'red' },
  WorkspaceService: { workspace: { docCollection: {} } },
};

vi.mock('@nota/infra', async importOriginal => ({
  ...(await importOriginal<typeof NotaInfra>()),
  useService: (service: { name: keyof typeof services }) =>
    services[service.name],
}));
vi.mock('@nota/core/modules/workbench', () => ({
  ViewService: class ViewService {},
}));
vi.mock('@nota/core/modules/organize', () => ({
  OrganizeService: class OrganizeService {},
}));
vi.mock('@nota/core/modules/tag', () => ({ TagService: class TagService {} }));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('@nota/track', () => ({
  track: {
    // eslint-disable-next-line rxjs/finnish -- Match the tracking client's public API.
    $: { navigationPanel: { organize: { createOrganizeItem: vi.fn() } } },
  },
}));
vi.mock('@nota/component', () => ({
  usePromptModal: () => ({
    openPromptModal: ({ onConfirm }: { onConfirm: (name: string) => void }) =>
      onConfirm(' Project '),
  }),
}));
vi.mock('@nota/core/blocksuite/block-suite-page-list/utils', () => ({
  usePageHelper: () => ({ createPage: vi.fn() }),
}));
vi.mock('@nota/core/desktop/components/navigation-panel', () => ({
  NavigationPanelFavorites: () => <span>Starred notes</span>,
  NavigationPanelTags: () => <span>All tags</span>,
  NavigationPanelTreeRoot: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock('@nota/core/desktop/components/navigation-panel/nodes/folder', () => ({
  NavigationPanelFolderNode: ({ nodeId }: { nodeId: string }) => (
    <span>{nodeId}</span>
  ),
}));

afterEach(cleanup);

test('a Favorites link opens the right section and tabs preserve other view parameters', () => {
  location$.next({ pathname: '/home', search: '?tab=favorites&x=1', hash: '' });
  render(<HomeLibrary />);
  expect(screen.getByText('Starred notes')).toBeTruthy();
  expect(screen.queryByLabelText(/New/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Tags' }));
  expect(screen.getByText('All tags')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('New tag'));
  expect(createTag).toHaveBeenCalledWith('Project', 'red');
  fireEvent.click(screen.getByRole('button', { name: 'Folders' }));
  expect(location$.value.search).toBe('?x=1');
});

test('folders exclude pinned notes, expand on demand and support creation', () => {
  location$.next({ pathname: '/home', search: '', hash: '' });
  render(<HomeLibrary />);
  expect(screen.queryByRole('button', { name: 'Untitled' })).toBeNull();
  expect(screen.queryByText('project')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Work' }));
  expect(screen.getByText('project')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('New folder'));
  expect(createFolder).toHaveBeenCalledWith('Project', 'first');
});
