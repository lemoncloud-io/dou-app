import type { RuntimeEngine } from '../engine';

import { logger } from '@chatic/logger';

import { coreEngine } from '../engine/engine';
import { fakeSessionView } from '../engine/testing/sessionView';
import { host } from './host/hostPorts';
import { providePlatform } from './platform';
import { initAppRuntime, resetRuntime, resetRuntimeEngine, runtimeEngine } from './init';
import { reportIssue } from './report/reportIssue';
import { registerSessionLogoutCallback } from './session/logoutCallbacks';

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const engine = { sessionController: jest.fn() } as unknown as RuntimeEngine;

afterEach(() => {
    resetRuntimeEngine();
    jest.clearAllMocks();
});

describe('initAppRuntime', () => {
    it('throws when the engine is read before the entry point handed one over', () => {
        expect(() => runtimeEngine()).toThrow(/initAppRuntime/);
    });

    it('hands the surface the engine it was given, and a later call replaces it', () => {
        initAppRuntime(engine);
        expect(runtimeEngine()).toBe(engine);

        const next = { ...engine } as RuntimeEngine;
        initAppRuntime(next);
        expect(runtimeEngine()).toBe(next);
    });

    it('warns when a different engine replaces the one already handed over, and not for the same one', () => {
        initAppRuntime(engine);
        initAppRuntime(engine);
        expect(logger.warn).not.toHaveBeenCalled();

        initAppRuntime({ ...engine } as RuntimeEngine);
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });
});

describe('resetRuntime', () => {
    it('returns the runtime to its state before the entry point ran', async () => {
        const session = fakeSessionView();
        const onLogout = jest.fn();
        const stop = registerSessionLogoutCallback(onLogout);
        initAppRuntime({ ...coreEngine, session });
        providePlatform({ issueOrigin: { hasShellBridge: () => false, pageUrl: () => '' }, device: () => ({}) });
        host.publish({ push: { kind: 'browser' } } as unknown as Parameters<typeof host.publish>[0]);

        resetRuntime();
        session.logout();

        expect(() => runtimeEngine()).toThrow(/initAppRuntime/);
        await expect(reportIssue('title', 'body', {})).rejects.toThrow('startRuntime');
        expect(host.isPublished).toBe(false);
        expect(onLogout).not.toHaveBeenCalled();
        stop();
    });
});
