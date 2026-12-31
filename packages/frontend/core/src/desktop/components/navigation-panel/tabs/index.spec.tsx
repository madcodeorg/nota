/**
 * @vitest-environment happy-dom
 */
import type * as NotaComponent from '@nota/component';
import type * as NotaInfra from '@nota/infra';
import { LiveData } from '@nota/infra';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activeTab$: null as unknown as LiveData<
    'folders' | 'favorites' | 'tags' | 'collections'
  >,
  setActiveTab: vi.fn(),
  createFolder: vi.fn(() => 'folder-new'),
  createPage: vi.fn(() => ({ id: 'doc-new' })),
  addFavorite: vi.fn(),
  createTag: vi.fn(),
  createCollection: vi.fn(() => 'collection-new'),
  openCollection: vi.fn(),
  openPromptModal: vi.fn(),
}));

vi.mock('@nota/component', async importOriginal => {
  const actual = await importOriginal<typeof NotaComponent>();
  return {
    ...actual,
    Tooltip: ({ children }: { children?: ReactNode }) => children ?? null,
    useDropTarget: () => ({
      dropTargetRef: { current: null },
      draggedOverDraggable: null,
      draggedOverPosition: null,
    }),
    usePromptModal: () => ({
      openPromptModal: mocks.openPromptModal,
    }),
  };
});

vi.mock('@nota/component/rename-modal', () => ({
  RenameModal: ({
    open,
    onRename,
  }: {
    open?: boolean;
    onRename?: (name: string) => void;
  }) =>
    open ? (
      <button
        type="button"
        data-testid="mock-rename-modal-confirm"
        onClick={() => onRename?.('Work')}
      >
        Confirm Tag
      </button>
    ) : null,
}));

vi.mock('@nota/core/blocksuite/block-suite-page-list/utils', () => ({
  usePageHelper: () => ({
    createPage: mocks.createPage,
  }),
}));

vi.mock('@nota/i18n', () => ({
  useI18n: () =>
    new Proxy(
      {},
      {
        get: (_target, prop: string) => () => {
          const map: Record<string, string> = {
            'com.affine.rootAppSidebar.favorites': 'Favorites',
            'com.affine.rootAppSidebar.tags': 'Tags',
            'com.affine.rootAppSidebar.collections': 'Collections',
            'com.affine.rootAppSidebar.tags.new-tag': 'New Tag',
            'com.affine.rootAppSidebar.explorer.organize-section-add-tooltip':
              'New folder',
            'com.affine.rootAppSidebar.explorer.fav-section-add-tooltip':
              'New favorite page',
            'com.affine.rootAppSidebar.explorer.tag-section-add-tooltip':
              'New tag',
            'com.affine.rootAppSidebar.explorer.collection-section-add-tooltip':
              'New collection',
          };
          return map[prop] ?? prop;
        },
      }
    ),
}));

vi.mock('@nota/track', () => ({
  track: {
    // eslint-disable-next-line rxjs/finnish
    $: {
      navigationPanel: {
        organize: {
          createOrganizeItem: vi.fn(),
          toggleFavorite: vi.fn(),
        },
        favorites: {
          drop: vi.fn(),
        },
      },
    },
  },
}));

vi.mock('@nota/infra', async importOriginal => {
  const actual = await importOriginal<typeof NotaInfra>();
  return {
    ...actual,
    useServices: () => ({
      appSidebarService: {
        sidebar: {
          activeTab$: mocks.activeTab$,
          setActiveTab: mocks.setActiveTab,
        },
      },
      organizeService: {
        folderTree: {
          rootFolder: {
            sortedChildren$: new actual.LiveData([{ id: 'f1' }]),
            createFolder: mocks.createFolder,
            indexAt: () => 'a0',
          },
        },
      },
      favoriteService: {
        favoriteList: {
          sortedList$: new actual.LiveData([
            { id: 'doc-1', type: 'doc' },
            { id: 'doc-2', type: 'doc' },
          ]),
          add: mocks.addFavorite,
          indexAt: () => 'a0',
        },
      },
      tagService: {
        tagList: {
          tags$: new actual.LiveData([{ id: 't1' }]),
          createTag: mocks.createTag,
        },
        randomTagColor: () => '#e0533c',
      },
      collectionService: {
        collections$: new actual.LiveData(new Map()),
        createCollection: mocks.createCollection,
      },
      workspaceService: {
        workspace: {
          docCollection: {},
        },
      },
      workbenchService: {
        workbench: {
          openCollection: mocks.openCollection,
        },
      },
    }),
  };
});

vi.mock('../sections/organize', () => ({
  NavigationPanelOrganize: ({
    embedded,
    renamingFolderId,
  }: {
    embedded?: boolean;
    renamingFolderId?: string | null;
  }) => (
    <div
      data-testid="mock-organize"
      data-embedded={String(embedded)}
      data-renaming={renamingFolderId ?? ''}
    />
  ),
}));

vi.mock('../sections/favorites', () => ({
  NavigationPanelFavorites: ({ embedded }: { embedded?: boolean }) => (
    <div data-testid="mock-favorites" data-embedded={String(embedded)} />
  ),
}));

vi.mock('../sections/tags', () => ({
  NavigationPanelTags: ({ embedded }: { embedded?: boolean }) => (
    <div data-testid="mock-tags" data-embedded={String(embedded)} />
  ),
}));

vi.mock('../sections/collections', () => ({
  NavigationPanelCollections: ({ embedded }: { embedded?: boolean }) => (
    <div data-testid="mock-collections" data-embedded={String(embedded)} />
  ),
}));

import { NavigationPanelTabs } from './index';

describe('NavigationPanelTabs', () => {
  beforeEach(() => {
    mocks.activeTab$ = new LiveData<
      'folders' | 'favorites' | 'tags' | 'collections'
    >('folders');
    mocks.setActiveTab.mockImplementation(tab => {
      mocks.activeTab$.next(tab);
    });
    vi.clearAllMocks();
    mocks.setActiveTab.mockImplementation(tab => {
      mocks.activeTab$.next(tab);
    });
  });

  afterEach(() => {
    cleanup();
  });

  test('switches between Folders, Favorites, Tags, and Collections tabs', () => {
    render(<NavigationPanelTabs />);

    expect(screen.getByTestId('mock-organize').dataset.embedded).toBe('true');

    fireEvent.click(screen.getByTestId('sidebar-nav-tab-favorites'));
    expect(mocks.setActiveTab).toHaveBeenCalledWith('favorites');
    expect(screen.getByTestId('mock-favorites').dataset.embedded).toBe('true');

    fireEvent.click(screen.getByTestId('sidebar-nav-tab-tags'));
    expect(mocks.setActiveTab).toHaveBeenCalledWith('tags');
    expect(screen.getByTestId('mock-tags').dataset.embedded).toBe('true');

    fireEvent.click(screen.getByTestId('sidebar-nav-tab-collections'));
    expect(mocks.setActiveTab).toHaveBeenCalledWith('collections');
    expect(screen.getByTestId('mock-collections').dataset.embedded).toBe(
      'true'
    );
  });

  test('runs the matching create action for the active tab', () => {
    render(<NavigationPanelTabs />);

    // Folders tab -> creates folder and passes renamingFolderId
    fireEvent.click(
      screen.getByTestId('navigation-panel-bar-add-organize-button')
    );
    expect(mocks.createFolder).toHaveBeenCalledWith('New Folder', 'a0');
    expect(screen.getByTestId('mock-organize').dataset.renaming).toBe(
      'folder-new'
    );

    // Favorites tab -> creates a favorited page
    fireEvent.click(screen.getByTestId('sidebar-nav-tab-favorites'));
    fireEvent.click(
      screen.getByTestId('navigation-panel-bar-add-favorite-button')
    );
    expect(mocks.createPage).toHaveBeenCalled();
    expect(mocks.addFavorite).toHaveBeenCalledWith('doc', 'doc-new', 'a0');

    // Tags tab -> opens tag modal and creates tag
    fireEvent.click(screen.getByTestId('sidebar-nav-tab-tags'));
    fireEvent.click(screen.getByTestId('navigation-panel-bar-add-tag-button'));
    fireEvent.click(screen.getByTestId('mock-rename-modal-confirm'));
    expect(mocks.createTag).toHaveBeenCalledWith('Work', '#e0533c');

    // Collections tab -> opens prompt modal
    fireEvent.click(screen.getByTestId('sidebar-nav-tab-collections'));
    fireEvent.click(
      screen.getByTestId('navigation-panel-bar-add-collection-button')
    );
    expect(mocks.openPromptModal).toHaveBeenCalledOnce();
  });
});
