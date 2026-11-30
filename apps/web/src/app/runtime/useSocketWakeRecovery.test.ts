import { renderHook } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { useSocketWakeRecovery } from './useSocketWakeRecovery';

const wake = jest.fn();

jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        connection: {
            useSocketWakeRecovery: jest.fn(() => wake),
        },
    },
}));

const foregroundHandlers: Array<() => void> = [];
jest.mock('../bridge', () => ({
    useAppForeground: (handler: () => void) => {
        foregroundHandlers.push(handler);
    },
}));

const mockCore = runtime.connection.useSocketWakeRecovery as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    foregroundHandlers.length = 0;
});

describe('useSocketWakeRecovery — web policy', () => {
    it('asks the runtime for the resume pass with the background refresh, and no window listeners', () => {
        renderHook(() => useSocketWakeRecovery());

        expect(mockCore).toHaveBeenCalledWith({ signals: 'none', mode: 'resume', refreshBackgroundClouds: true });
    });

    it('wakes the runtime on every foreground signal from the shell', () => {
        renderHook(() => useSocketWakeRecovery());

        foregroundHandlers.forEach(handler => handler());

        expect(wake).toHaveBeenCalledTimes(1);
    });
});
