import { act, renderHook } from '@testing-library/react';

import { recoverSocketsOnResume, recoverUnverifiedSockets } from '@chatic/runtime/api/connection';
import { refreshBackgroundClouds } from '@chatic/runtime/api/sync';

import { SOCKET_WAKE_THROTTLE_MS, useSocketWakeRecovery } from './useSocketWakeRecovery';

jest.mock('@chatic/runtime/api/connection', () => ({
    recoverSocketsOnResume: jest.fn().mockResolvedValue(undefined),
    recoverUnverifiedSockets: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@chatic/runtime/api/sync', () => ({
    refreshBackgroundClouds: jest.fn(),
}));

const onResume = recoverSocketsOnResume as jest.Mock;
const unverified = recoverUnverifiedSockets as jest.Mock;
const refreshBackground = refreshBackgroundClouds as jest.Mock;

let now = 0;
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
    jest.clearAllMocks();
    now = 100_000;
    visibility = 'visible';
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});

afterEach(() => {
    jest.restoreAllMocks();
});

const fire = (target: EventTarget, type: string) => act(() => void target.dispatchEvent(new Event(type)));

describe('useSocketWakeRecovery', () => {
    describe('window signals (the default)', () => {
        it.each([
            ['focus', window],
            ['online', window],
            ['visibilitychange', document],
        ] as const)('recovers the unverified sockets on %s', (type, target) => {
            renderHook(() => useSocketWakeRecovery());

            fire(target, type);

            expect(unverified).toHaveBeenCalledTimes(1);
            expect(onResume).not.toHaveBeenCalled();
            expect(refreshBackground).not.toHaveBeenCalled();
        });

        it('ignores a signal while the page is hidden', () => {
            renderHook(() => useSocketWakeRecovery());
            visibility = 'hidden';

            fire(document, 'visibilitychange');
            fire(window, 'online');

            expect(unverified).not.toHaveBeenCalled();
        });

        it('does not let a hidden-page signal start the throttle window', () => {
            renderHook(() => useSocketWakeRecovery());
            visibility = 'hidden';
            fire(document, 'visibilitychange');

            visibility = 'visible';
            now += 1_000;
            fire(window, 'focus');

            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('stops listening once unmounted', () => {
            const { unmount } = renderHook(() => useSocketWakeRecovery());
            unmount();

            fire(window, 'focus');

            expect(unverified).not.toHaveBeenCalled();
        });

        it('does not listen to the window when the app brings its own signal', () => {
            renderHook(() => useSocketWakeRecovery({ signals: 'none' }));

            fire(window, 'focus');
            fire(window, 'online');

            expect(unverified).not.toHaveBeenCalled();
        });
    });

    describe('online signal only', () => {
        it('recovers on online and ignores focus and visibilitychange', () => {
            renderHook(() => useSocketWakeRecovery({ signals: 'online' }));

            fire(window, 'focus');
            fire(document, 'visibilitychange');
            expect(unverified).not.toHaveBeenCalled();

            fire(window, 'online');
            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('ignores online while the page is hidden, without starting the throttle window', () => {
            renderHook(() => useSocketWakeRecovery({ signals: 'online' }));
            visibility = 'hidden';
            fire(window, 'online');
            expect(unverified).not.toHaveBeenCalled();

            visibility = 'visible';
            now += 1_000;
            fire(window, 'online');
            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('folds online into the window a returned wake started', () => {
            const { result } = renderHook(() => useSocketWakeRecovery({ signals: 'online' }));

            act(() => result.current());
            now += 1_000;
            fire(window, 'online');

            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('stops listening once unmounted', () => {
            const { unmount } = renderHook(() => useSocketWakeRecovery({ signals: 'online' }));
            unmount();

            fire(window, 'online');

            expect(unverified).not.toHaveBeenCalled();
        });
    });

    describe('throttle', () => {
        it('folds signals inside the window into one recovery', () => {
            renderHook(() => useSocketWakeRecovery());

            fire(window, 'focus');
            now += 1_000;
            fire(window, 'online');
            now += SOCKET_WAKE_THROTTLE_MS - 1_001;
            fire(document, 'visibilitychange');

            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('takes its window from throttleMs', () => {
            renderHook(() => useSocketWakeRecovery({ throttleMs: 500 }));

            fire(window, 'focus');
            now += 501;
            fire(window, 'focus');

            expect(unverified).toHaveBeenCalledTimes(2);
        });

        it('recovers again once the window has passed', () => {
            renderHook(() => useSocketWakeRecovery());

            fire(window, 'focus');
            now += SOCKET_WAKE_THROTTLE_MS + 1;
            fire(window, 'focus');

            expect(unverified).toHaveBeenCalledTimes(2);
        });
    });

    describe('policy', () => {
        it('runs the resume pass and the background refresh together, throttled as one', () => {
            const { result } = renderHook(() =>
                useSocketWakeRecovery({ signals: 'none', mode: 'resume', refreshBackgroundClouds: true })
            );

            act(() => result.current());
            now += 1_000;
            act(() => result.current());

            expect(onResume).toHaveBeenCalledTimes(1);
            expect(refreshBackground).toHaveBeenCalledTimes(1);
            expect(unverified).not.toHaveBeenCalled();
        });

        it('does nothing while disabled, and starts listening when enabled', () => {
            const { result, rerender } = renderHook(({ enabled }) => useSocketWakeRecovery({ enabled }), {
                initialProps: { enabled: false },
            });

            fire(window, 'focus');
            act(() => result.current());
            expect(unverified).not.toHaveBeenCalled();

            rerender({ enabled: true });
            fire(window, 'focus');
            expect(unverified).toHaveBeenCalledTimes(1);
        });

        it('detaches and goes quiet when disabled again', () => {
            const { result, rerender } = renderHook(({ enabled }) => useSocketWakeRecovery({ enabled }), {
                initialProps: { enabled: true },
            });

            rerender({ enabled: false });
            fire(window, 'focus');
            act(() => result.current());

            expect(unverified).not.toHaveBeenCalled();
        });

        it('keeps the same wake function across renders', () => {
            const { result, rerender } = renderHook(({ mode }) => useSocketWakeRecovery({ signals: 'none', mode }), {
                initialProps: { mode: 'unverified' as const } as { mode: 'unverified' | 'resume' },
            });
            const first = result.current;

            rerender({ mode: 'resume' });
            act(() => result.current());

            expect(result.current).toBe(first);
            expect(onResume).toHaveBeenCalledTimes(1);
        });

        it('swallows a failed recovery', async () => {
            const unhandled = jest.fn();
            process.on('unhandledRejection', unhandled);
            unverified.mockRejectedValueOnce(new Error('socket gone'));
            const { result } = renderHook(() => useSocketWakeRecovery({ signals: 'none' }));

            act(() => result.current());
            await new Promise(resolve => setTimeout(resolve, 0));
            process.off('unhandledRejection', unhandled);

            expect(unverified).toHaveBeenCalledTimes(1);
            expect(unhandled).not.toHaveBeenCalled();
        });
    });
});
