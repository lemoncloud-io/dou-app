import { createJSONStorage } from 'zustand/middleware';

import { asDomStorage } from '@chatic/storage-compose';

import type { KeyValueStore } from '@chatic/storage-compose';

export const persistStorageOver = (store: KeyValueStore) => createJSONStorage(() => asDomStorage(store));
