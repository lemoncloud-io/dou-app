import type { CacheType } from '@chatic/bridge-messages';
import type { DataContextProvider } from '@chatic/data-model';
import type { CacheStorage, DbPort } from '@chatic/data-local';
import { NativeCacheMetricsSource, NativeDBAdapter, NativeGlobalSearchSource } from '@chatic/db-bridge';
import type { CacheBridgeClient } from '@chatic/db-bridge';

export const NATIVE_CACHE_ROUTE = 'native';

export const nativeLocalCachePorts = (client: CacheBridgeClient): DbPort => ({
    route: () => NATIVE_CACHE_ROUTE,
    storage: <TType extends CacheType>(
        type: TType,
        route: string,
        contextProvider: DataContextProvider
    ): CacheStorage<TType> => {
        if (route !== NATIVE_CACHE_ROUTE) {
            throw new Error(`[runtime-mobile] unknown cache route '${route}' for '${type}'`);
        }
        return new NativeDBAdapter(client, type, contextProvider, { handlesMessage: () => true });
    },
    routed: () => undefined,
    globalSearch: () => new NativeGlobalSearchSource(client),
    metrics: () => new NativeCacheMetricsSource(),
});
