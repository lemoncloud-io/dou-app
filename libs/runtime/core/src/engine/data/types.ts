import type { DataContext } from '@chatic/data-model';
import type { DataRepositories } from '@chatic/data-repositories';

export interface IDataManager {
    getRepositories(): DataRepositories;
    getContext(): DataContext;
    getScopedRepositories(cid: string): DataRepositories;
    getScopedContext(cid: string): DataContext;
}

export type { CacheAssemblyOptions } from '@chatic/data-local';
