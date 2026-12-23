import { logger } from '@chatic/logger';
import { runtimeInstance } from '../../engine/runtimeInstance';

const callbacks = new Set<() => void>();

const runCallbacks = (): void => {
    for (const callback of [...callbacks]) {
        try {
            callback();
        } catch (error) {
            logger.error('AUTH', 'A sign-out callback threw', { error });
        }
    }
};

const attach = (): void => {
    const instance = runtimeInstance();
    if (instance.stopLogoutCallbacks || !instance.engine || callbacks.size === 0) return;
    instance.stopLogoutCallbacks = instance.engine.session.onLogout(runCallbacks);
};

export const registerSessionLogoutCallback = (callback: () => void): (() => void) => {
    callbacks.add(callback);
    attach();
    return () => {
        callbacks.delete(callback);
    };
};

export const attachLogoutCallbacks = (): void => {
    const instance = runtimeInstance();
    instance.stopLogoutCallbacks?.();
    instance.stopLogoutCallbacks = undefined;
    attach();
};
