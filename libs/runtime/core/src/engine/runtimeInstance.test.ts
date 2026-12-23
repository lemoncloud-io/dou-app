import { createRuntimeInstance } from './runtimeInstance';

describe('createRuntimeInstance', () => {
    it('starts empty', () => {
        expect(createRuntimeInstance()).toEqual({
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
    });
});
