import './setup-worker';

import { type MessageCommunicapable, OpConsumer } from '@nota/infra/op';
import { selectRpcMethods } from '@nota/mobile-shared/nbstore/rpc';
import { broadcastChannelStorages } from '@nota/nbstore/broadcast-channel';
import { cloudStorages, configureSocketAuthMethod } from '@nota/nbstore/cloud';
import { notaE2eeStorages } from '@nota/nbstore/e2ee';
import { googleDriveStorages } from '@nota/nbstore/google-drive';
import { idbStoragesIndexerOnly } from '@nota/nbstore/idb';
import {
  bindNativeDBApis,
  type NativeDBApis,
  SqliteDocStorage,
  sqliteStorages,
} from '@nota/nbstore/sqlite';
import {
  StoreManagerConsumer,
  type WorkerManagerOps,
} from '@nota/nbstore/worker/consumer';
import { AsyncCall } from 'async-call-rpc';

import { AndroidSqliteDocStorage } from './plugins/nbstore/doc';
import { readEndpointToken } from './proxy';

configureSocketAuthMethod((endpoint, cb) => {
  readEndpointToken(endpoint)
    .then(token => {
      cb({ token });
    })
    .catch(e => {
      console.error(e);
    });
});

globalThis.addEventListener('message', e => {
  if (e.data.type === 'native-db-api-channel') {
    const port = e.ports[0] as MessagePort;
    const rpc = AsyncCall<NativeDBApis>(
      {},
      {
        channel: {
          on(listener) {
            const f = (e: MessageEvent<any>) => {
              listener(e.data);
            };
            port.addEventListener('message', f);
            return () => {
              port.removeEventListener('message', f);
            };
          },
          send(data) {
            port.postMessage(data);
          },
        },
        log: false,
      }
    );
    bindNativeDBApis(selectRpcMethods(rpc, e.data.methods));
    port.start();
  }
});

const consumer = new OpConsumer<WorkerManagerOps>(
  globalThis as MessageCommunicapable
);

const storeManager = new StoreManagerConsumer([
  ...idbStoragesIndexerOnly,
  ...sqliteStorages.map(storage =>
    storage === SqliteDocStorage ? AndroidSqliteDocStorage : storage
  ),
  ...broadcastChannelStorages,
  ...cloudStorages,
  ...googleDriveStorages,
  ...notaE2eeStorages,
]);

storeManager.bindConsumer(consumer);
