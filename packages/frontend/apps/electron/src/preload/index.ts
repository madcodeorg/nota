import { isInternalUrl } from '../shared/internal-origin';

const locationLike = (globalThis as { location?: { href?: unknown } }).location;

if (
  typeof locationLike?.href === 'string' &&
  isInternalUrl(locationLike.href)
) {
  // Install bridges synchronously before the renderer starts. Importing them
  // eagerly would also start IPC and storage hydration on external pages.
  require('./bootstrap');
}
