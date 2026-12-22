export type { CacheDomainVersions, CacheTtlMeta, CacheType, CacheViewBase } from '@chatic/ports';

export type PagingMeta = {
    page?: number;
    cursorNo?: number;
    limit?: number;
    total?: number;
    readNo?: number;
    took?: number;
};
