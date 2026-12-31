import type { RouteObject } from 'react-router-dom';

import { NotesLayout } from './pages/workspace/detail-page/notes-layout';

export const workbenchRoutes: RouteObject[] = [
  {
    path: '/chat',
    lazy: () => import('./pages/workspace/chat/index'),
  },
  {
    path: '/meetings',
    lazy: () => import('./pages/workspace/meetings'),
  },
  {
    // Home and All Notes keep the editor pool mounted when switching views.
    Component: NotesLayout,
    children: [
      {
        path: '/home',
        lazy: () => import('./pages/workspace/home'),
      },
      {
        path: '/all',
        lazy: () => import('./pages/workspace/all-page/all-page'),
      },
      {
        path: '/:pageId',
        element: null,
        lazy: () => import('./pages/workspace/detail-page/detail-page'),
      },
    ],
  },
  {
    path: '/collection',
    lazy: () => import('./pages/workspace/all-collection'),
  },
  {
    path: '/collection/:collectionId',
    lazy: () => import('./pages/workspace/collection/index'),
  },
  {
    path: '/tag',
    lazy: () => import('./pages/workspace/all-tag'),
  },
  {
    path: '/tag/:tagId',
    lazy: () => import('./pages/workspace/tag'),
  },
  {
    path: '/graph',
    lazy: () => import('./pages/workspace/graph'),
  },
  {
    path: '/tasks',
    lazy: () => import('./pages/workspace/tasks'),
  },
  {
    path: '/trash',
    lazy: () => import('./pages/workspace/trash-page'),
  },
  {
    path: '/:pageId/attachments/:attachmentId',
    lazy: () => import('./pages/workspace/attachment/index'),
  },
  {
    path: '/journals',
    lazy: () => import('./pages/workspace/journals'),
  },
  {
    path: '/settings',
    lazy: () => import('./pages/workspace/settings'),
  },
  {
    path: '*',
    lazy: () => import('./pages/404'),
  },
];
