import { logger } from '@chatic/logger';

import type { DataRepositories, DataRepositoriesOptions } from '@chatic/data-repositories';
import { DataManager } from './DataManager';
import type { CacheAssemblyOptions, IDataManager } from './types';
import { runtimeInstance } from '../runtimeInstance';

export interface DataRuntime {
    manager: IDataManager;
    repositories: DataRepositories;
}

const createDataRuntime = (
    repositoryOptions?: DataRepositoriesOptions,
    cacheOptions?: CacheAssemblyOptions
): DataRuntime => {
    const manager = new DataManager(repositoryOptions, cacheOptions);

    return {
        manager,
        repositories: manager.getRepositories(),
    };
};

export interface DataRuntimeConfig {
    repositories?: DataRepositoriesOptions;
    cache?: CacheAssemblyOptions;
}

export const configureDataRuntime = ({ repositories, cache }: DataRuntimeConfig): void => {
    const instance = runtimeInstance();
    if (instance.data) {
        logger.warn('CACHE', '[data-runtime] configureDataRuntime called after the runtime was created; ignored');
        return;
    }
    if (repositories) {
        instance.pendingRepositoryOptions = { ...instance.pendingRepositoryOptions, ...repositories };
    }
    if (cache) {
        instance.pendingCacheOptions = { ...instance.pendingCacheOptions, ...cache };
    }
};

export const getDataRuntime = (): DataRuntime => {
    const instance = runtimeInstance();
    if (!instance.data) {
        instance.data = createDataRuntime(instance.pendingRepositoryOptions, instance.pendingCacheOptions);
    }
    return instance.data;
};

export const getDataManager = (): IDataManager => {
    return getDataRuntime().manager;
};

export const getRepositories = (): DataRepositories => {
    return getDataRuntime().repositories;
};
