import { type Framework } from '@nota/infra';

import {
  GlobalCache,
  GlobalSessionState,
  GlobalState,
} from './providers/global';
import {
  GlobalCacheService,
  GlobalSessionStateService,
  GlobalStateService,
} from './services/global';

/**
 * Registers only global state/cache storage services without pulling NbstoreService
 * (SQLite/Yjs/crawlers) into lightweight renderer windows like shell and popup.
 */
export const configureGlobalStorageModule = (framework: Framework) => {
  framework.service(GlobalStateService, [GlobalState]);
  framework.service(GlobalCacheService, [GlobalCache]);
  framework.service(GlobalSessionStateService, [GlobalSessionState]);
};
