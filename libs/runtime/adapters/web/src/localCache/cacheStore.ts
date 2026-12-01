import type { CacheType } from '@chatic/bridge-messages';
import type { DataContextProvider } from '@chatic/data-model';
import type { CacheAssemblyOptions, CacheStorage, IGlobalCacheSearchSource } from '@chatic/data-local';

export interface WebCacheStore {
    storage<TType extends CacheType>(
        type: TType,
        contextProvider: DataContextProvider,
        options?: CacheAssemblyOptions
    ): CacheStorage<TType>;
}

export interface SearchableWebCacheStore extends WebCacheStore {
    globalSearch(): IGlobalCacheSearchSource;
}
