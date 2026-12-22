import type { DbSearchSource } from '@chatic/ports';

export type {
    DbSearchSource,
    GlobalCacheContext,
    GlobalCacheContextQuery,
    GlobalCacheRef,
    GlobalCacheSearchQuery,
    GlobalCacheSearchResult,
} from '@chatic/ports';

export const globalCacheRefKey = (cid: string, id: string): string => `${cid}:${id}`;

export type IGlobalCacheSearchSource = DbSearchSource;
