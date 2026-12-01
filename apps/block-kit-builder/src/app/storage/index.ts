import { createJSONStorage } from 'zustand/middleware';

import { asDomStorage, TolerantStore } from '@chatic/storage-compose';
import { WebStore } from '@chatic/storage-web-local';

import type { KeyValueStore } from '@chatic/storage-compose';

export const deviceStore: KeyValueStore = new TolerantStore(WebStore.local());

export const persistStorageOver = (store: KeyValueStore) => createJSONStorage(() => asDomStorage(store));
