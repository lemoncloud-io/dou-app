import type { DataRepositoriesOptions } from '@chatic/data-repositories';

import type { DataRuntime } from './data/runtime';
import type { CacheAssemblyOptions } from './data/types';
import type { StateOutboxSample } from './data/factories/outboxFactory';
import type { RuntimeEngine } from './engine';
import type { RuntimePlatform } from './platform';
import type { RuntimeStorePorts } from './storage/runtimeStores';

export interface RuntimeInstance {
    booted: boolean;
    engine: RuntimeEngine | null;
    platform: RuntimePlatform | null;
    stores: RuntimeStorePorts | null;
    data: DataRuntime | null;
    pendingRepositoryOptions: DataRepositoriesOptions | undefined;
    pendingCacheOptions: CacheAssemblyOptions | undefined;
    outboxSampleObserver: ((sample: StateOutboxSample) => void) | undefined;
    stopStateObserver: (() => void) | undefined;
    stopConfigStateLog: (() => void) | undefined;
    stopLogoutCallbacks: (() => void) | undefined;
}

export const createRuntimeInstance = (): RuntimeInstance => ({
    booted: false,
    engine: null,
    platform: null,
    stores: null,
    data: null,
    pendingRepositoryOptions: undefined,
    pendingCacheOptions: undefined,
    outboxSampleObserver: undefined,
    stopStateObserver: undefined,
    stopConfigStateLog: undefined,
    stopLogoutCallbacks: undefined,
});

const defaultInstance: RuntimeInstance = createRuntimeInstance();

export const runtimeInstance = (): RuntimeInstance => defaultInstance;
