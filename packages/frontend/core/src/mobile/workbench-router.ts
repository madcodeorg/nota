import type { RouteObject } from 'react-router-dom';

import { Component as Home } from './pages/workspace/home';
import { loadMobileDetailPage } from './utils/preload-doc';

export const workbenchRoutes = [
  {
    path: '/home',
    Component: Home,
  },
  {
    path: '/search',
    lazy: () => import('./pages/workspace/search'),
  },
  {
    path: '/all',
    lazy: () => import('./pages/workspace/all'),
  },
  {
    path: '/ai',
    lazy: () => import('./pages/workspace/ai'),
  },
  {
    path: '/meetings',
    lazy: () => import('./pages/workspace/meetings'),
  },
  {
    path: '/collection',
    lazy: () => import('./pages/workspace/collection'),
  },
  {
    path: '/collection/:collectionId',
    lazy: () => import('./pages/workspace/collection/detail'),
  },
  {
    path: '/tag',
    lazy: () => import('./pages/workspace/tag'),
  },
  {
    path: '/tag/:tagId',
    lazy: () => import('./pages/workspace/tag/detail'),
  },
  {
    path: '/journals',
    lazy: () => import('./pages/workspace/journals'),
  },
  {
    path: '/trash',
    lazy: () => import('./pages/workspace/trash'),
  },
  {
    path: '/:pageId',
    lazy: loadMobileDetailPage,
  },
  {
    path: '*',
    lazy: () => import('./pages/404'),
  },
] satisfies [RouteObject, ...RouteObject[]];
