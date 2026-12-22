import { useCallback } from 'react';

import { globalCacheRefKey, resolveCacheContext, searchCache } from '@chatic/runtime/api';
import type { GlobalCacheContext, GlobalCacheRef, GlobalCacheSearchResult } from '@chatic/runtime/api';

export const useGlobalCacheSearch = () => {
    const search = useCallback(
        (keyword: string, options?: { cid?: string; chatLimit?: number }): Promise<GlobalCacheSearchResult> =>
            searchCache(keyword, options),
        []
    );

    const resolveContext = useCallback(
        (refs: { cids: string[]; channelRefs: GlobalCacheRef[] }): Promise<GlobalCacheContext> =>
            resolveCacheContext(refs),
        []
    );

    return { search, resolveContext };
};

export { globalCacheRefKey };
