import { config } from '@chatic/config';

import type { BackfillOptions, BackfillOptionsSource } from './types';

const SHARED = 'sync.backfill';

const keysOf = (kind: string): Record<keyof BackfillOptions, string> => ({
    enabled: `${SHARED}.${kind}.enabled`,
    depth: `${SHARED}.${kind}.depth`,
    pageSize: `${SHARED}.${kind}.pageSize`,
    intervalMs: `${SHARED}.intervalMs`,
    pagesPerRun: `${SHARED}.pagesPerRun`,
    runEveryMs: `${SHARED}.runEveryMs`,
    dailyPages: `${SHARED}.dailyPages`,
    retryInitialMs: `${SHARED}.retryInitialMs`,
    retryMaxMs: `${SHARED}.retryMaxMs`,
});

export const createConfigBackfillOptions = (kind: string): BackfillOptionsSource => {
    const keys = keysOf(kind);
    const read = (name: keyof BackfillOptions): number => config.get<number>(keys[name]) ?? 0;
    return {
        get: () => ({
            enabled: config.get<boolean>(keys.enabled) ?? false,
            depth: read('depth'),
            pageSize: read('pageSize'),
            intervalMs: read('intervalMs'),
            pagesPerRun: read('pagesPerRun'),
            runEveryMs: read('runEveryMs'),
            dailyPages: read('dailyPages'),
            retryInitialMs: read('retryInitialMs'),
            retryMaxMs: read('retryMaxMs'),
        }),
        subscribe: onChange => config.subscribe(Object.values(keys), onChange),
    };
};
