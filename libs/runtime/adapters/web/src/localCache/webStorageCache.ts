import type { CacheType } from '@chatic/bridge-messages';
import { KeyValueTable } from '@chatic/data-local';
import type { DataContextProvider } from '@chatic/data-model';
import type { CacheStorage } from '@chatic/data-local';
import { getRecordedCloudIds, identityStore } from '@chatic/session';
import { asDomStorage } from '@chatic/storage-compose';
import type { KeyValueStore } from '@chatic/storage-compose';

import type { WebCacheStore } from './cacheStore';
import { InvitedCloudImportStorage } from './invitedCloudImport';

export interface WebStorageCacheOptions {
    tab: KeyValueStore;
    importFrom: WebCacheStore;
    getDelegatorId?: () => string | null;
    getRecordedCloudIds?: () => string[];
}

export const webStorageCache = ({
    tab: tabStore,
    importFrom,
    getDelegatorId = () => identityStore.getDelegatorId(),
    getRecordedCloudIds: recordedCloudIds = getRecordedCloudIds,
}: WebStorageCacheOptions): WebCacheStore => ({
    storage: <TType extends CacheType>(type: TType, contextProvider: DataContextProvider): CacheStorage<TType> => {
        const store = new KeyValueTable(tabStore, type, contextProvider);
        if (type !== 'invitecloud') return store;
        return new InvitedCloudImportStorage(
            store as unknown as CacheStorage<'invitecloud'>,
            () => importFrom.storage('invitecloud', contextProvider),
            { marker: asDomStorage(tabStore), getDelegatorId, getRecordedCloudIds: recordedCloudIds }
        ) as unknown as CacheStorage<TType>;
    },
});
