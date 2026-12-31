import { getWorkerUrl } from '@nota/env/worker';

let nbstoreWorker: SharedWorker | Worker | null = null;

export function getOrCreateNbstoreWorker(): SharedWorker | Worker {
  if (!nbstoreWorker) {
    const workerUrl = getWorkerUrl('nbstore');
    nbstoreWorker = window.SharedWorker
      ? new SharedWorker(workerUrl, { name: 'nota-shared-worker' })
      : new Worker(workerUrl);
  }
  return nbstoreWorker;
}
