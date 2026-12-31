import { NotaSyncDocStorage } from './nota-sync';
import { NotaSyncBlobStorage } from './nota-sync-blob';

export * from './crypto';
export * from './nota-sync';
export * from './nota-sync-blob';

export const notaE2eeStorages = [NotaSyncDocStorage, NotaSyncBlobStorage];
