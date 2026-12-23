import { logger } from '@chatic/logger';
import type { RuntimeEngine } from '../engine';
import { resetRuntimeInstance, runtimeInstance } from '../engine/runtimeInstance';
import { host } from './host/hostPorts';

import { attachLogoutCallbacks } from './session/logoutCallbacks';

export const initAppRuntime = (next: RuntimeEngine): void => {
    const instance = runtimeInstance();
    if (instance.engine && instance.engine !== next) {
        logger.warn('WEB_CORE', '[initAppRuntime] the engine was replaced — mounted hosts keep the previous one');
    }
    instance.engine = next;
    attachLogoutCallbacks();
};

export const runtimeEngine = (): RuntimeEngine => {
    const { engine } = runtimeInstance();
    if (!engine) {
        throw new Error(
            '[runtime] the runtime engine was read before initAppRuntime(engine) — the entry point has to ' +
                'start one (startRuntime with the app declaration) before render.'
        );
    }
    return engine;
};

export const resetRuntimeEngine = (): void => {
    const instance = runtimeInstance();
    instance.stopLogoutCallbacks?.();
    instance.stopLogoutCallbacks = undefined;
    instance.engine = null;
};

export const resetRuntime = (): void => {
    resetRuntimeInstance();
    host.resetForTests();
};
