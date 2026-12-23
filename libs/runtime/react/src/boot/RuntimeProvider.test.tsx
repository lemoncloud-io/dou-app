import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { initAppRuntime, resetRuntimeEngine } from '@chatic/runtime/api';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { useHostControllers } from '../connection/hooks/useHostControllers';
import { useDeviceTokenRegistration } from '../push/hooks/useDeviceTokenRegistration';
import { useCloudCredentialGuard, useSessionStalenessGuard } from '../session';
import { RuntimeProvider } from './RuntimeProvider';

jest.mock('../session', () => ({
    ...jest.requireActual('../session'),
    useDynamicDeviceId: () => ({ deviceId: 'device-1', firebaseInstallationId: 'fid-1', isReady: true }),
}));

const engineNamed = (name: string) => {
    const guard = { start: () => () => undefined, check: () => Promise.resolve(), setPolicy: () => undefined };
    return {
        name,
        relayCredentialGuard: jest.fn(() => guard),
        cloudCredentialGuard: jest.fn(() => guard),
        sessionController: jest.fn(() => ({})),
        connectionController: jest.fn(() => ({})),
        pushRegistration: jest.fn(() => ({ start: () => () => undefined, notifyForeground: () => undefined })),
    };
};

const providing =
    (engine: ReturnType<typeof engineNamed>) =>
    ({ children }: { children: ReactNode }) => (
        <RuntimeProvider engine={engine as unknown as RuntimeEngine}>{children}</RuntimeProvider>
    );

afterEach(() => resetRuntimeEngine());

describe('RuntimeProvider', () => {
    it('gives the hooks below it the engine it was handed, not the default one', () => {
        const fallback = engineNamed('default');
        const provided = engineNamed('provided');
        initAppRuntime(fallback as unknown as RuntimeEngine);

        renderHook(() => useSessionStalenessGuard({ intervalMs: null }), { wrapper: providing(provided) });
        renderHook(() => useCloudCredentialGuard(), { wrapper: providing(provided) });
        renderHook(() => useHostControllers(), { wrapper: providing(provided) });
        renderHook(() => useDeviceTokenRegistration(null), { wrapper: providing(provided) });

        expect(provided.relayCredentialGuard).toHaveBeenCalledTimes(1);
        expect(provided.cloudCredentialGuard).toHaveBeenCalledTimes(1);
        expect(fallback.relayCredentialGuard).not.toHaveBeenCalled();
        expect(fallback.cloudCredentialGuard).not.toHaveBeenCalled();
        expect(provided.sessionController).toHaveBeenCalledTimes(1);
        expect(provided.connectionController).toHaveBeenCalledTimes(1);
        expect(provided.pushRegistration).toHaveBeenCalledTimes(1);
        expect(fallback.sessionController).not.toHaveBeenCalled();
        expect(fallback.connectionController).not.toHaveBeenCalled();
        expect(fallback.pushRegistration).not.toHaveBeenCalled();
    });

    it('leaves a hook outside any provider on the default engine', () => {
        const fallback = engineNamed('default');
        initAppRuntime(fallback as unknown as RuntimeEngine);

        renderHook(() => useSessionStalenessGuard({ intervalMs: null }));

        expect(fallback.relayCredentialGuard).toHaveBeenCalledTimes(1);
    });

    it('still names the missing start when neither a provider nor a default engine is there', () => {
        expect(() => renderHook(() => useSessionStalenessGuard({ intervalMs: null }))).toThrow(/initAppRuntime/);
    });
});
