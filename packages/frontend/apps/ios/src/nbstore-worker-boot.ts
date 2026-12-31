import { getWorkerUrl } from '@nota/env/worker';

let nbstoreWorker: Worker | null = null;

export function getOrCreateNbstoreWorker(): Worker {
  nbstoreWorker ??= new Worker(getWorkerUrl('nbstore'));
  return nbstoreWorker;
}
