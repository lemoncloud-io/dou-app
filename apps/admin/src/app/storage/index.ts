import { TolerantStore } from '@chatic/storage-compose';
import { WebStore } from '@chatic/storage-web-local';

import type { KeyValueStore } from '@chatic/storage-compose';

export const localStore: KeyValueStore = WebStore.local();
export const deviceStore: KeyValueStore = new TolerantStore(localStore);
export const tabStore: KeyValueStore = WebStore.session();
