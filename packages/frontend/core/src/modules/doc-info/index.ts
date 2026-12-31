import { type Framework } from '@nota/infra';
import { type ComponentProps, createElement, lazy, Suspense } from 'react';

import { DocsService } from '../doc/services/docs';
import { DocsSearchService } from '../docs-search';
import { WorkspaceScope } from '../workspace';
import { DocDatabaseBacklinksService } from './services/doc-database-backlinks';
import type { DocDatabaseBacklinkInfo as DocDatabaseBacklinkInfoType } from './views/database-properties/doc-database-backlink-info';

const LazyDocDatabaseBacklinkInfo = lazy(() =>
  import('./views/database-properties/doc-database-backlink-info').then(
    module => ({
      default: module.DocDatabaseBacklinkInfo,
    })
  )
);

export function DocDatabaseBacklinkInfo(
  props: ComponentProps<typeof DocDatabaseBacklinkInfoType>
) {
  return createElement(
    Suspense,
    { fallback: null },
    createElement(LazyDocDatabaseBacklinkInfo, props)
  );
}

export function configureDocInfoModule(framework: Framework) {
  framework
    .scope(WorkspaceScope)
    .service(DocDatabaseBacklinksService, [DocsService, DocsSearchService]);
}
