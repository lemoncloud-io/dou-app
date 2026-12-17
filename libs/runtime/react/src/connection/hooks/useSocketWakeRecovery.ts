import { useCallback, useEffect, useRef } from 'react';

import { recoverSocketsOnResume, recoverUnverifiedSockets } from '@chatic/runtime/api/connection';
import { refreshBackgroundClouds as refreshBackgroundCloudsNow } from '@chatic/runtime/api/sync';

export type SocketWakeRecoveryMode = 'resume' | 'unverified';

export type SocketWakeSignals = 'window' | 'online' | 'none';

export interface SocketWakeRecoveryOptions {
    enabled?: boolean;
    signals?: SocketWakeSignals;
    mode?: SocketWakeRecoveryMode;
    refreshBackgroundClouds?: boolean;
    throttleMs?: number;
}

export const SOCKET_WAKE_THROTTLE_MS = 5_000;

const recoverFor = (mode: SocketWakeRecoveryMode): Promise<void> =>
    mode === 'resume' ? recoverSocketsOnResume() : recoverUnverifiedSockets();

export const useSocketWakeRecovery = ({
    enabled = true,
    signals = 'window',
    mode = 'unverified',
    refreshBackgroundClouds = false,
    throttleMs = SOCKET_WAKE_THROTTLE_MS,
}: SocketWakeRecoveryOptions = {}): (() => void) => {
    const lastWakeRef = useRef(0);
    const policyRef = useRef({ enabled, mode, refreshBackgroundClouds, throttleMs });
    policyRef.current = { enabled, mode, refreshBackgroundClouds, throttleMs };

    const wake = useCallback(() => {
        const policy = policyRef.current;
        if (!policy.enabled) return;
        const now = Date.now();
        if (now - lastWakeRef.current < policy.throttleMs) return;
        lastWakeRef.current = now;
        void recoverFor(policy.mode).catch(() => undefined);
        if (policy.refreshBackgroundClouds) refreshBackgroundCloudsNow();
    }, []);

    // ratchet-allow useEffect -- attaches the window wake listeners while enabled and detaches them after
    useEffect(() => {
        if (!enabled || signals === 'none' || typeof window === 'undefined') return;
        const onWindowWake = () => {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
            wake();
        };
        const everySignal = signals === 'window';
        window.addEventListener('online', onWindowWake);
        if (everySignal) {
            window.addEventListener('focus', onWindowWake);
            document.addEventListener('visibilitychange', onWindowWake);
        }
        return () => {
            window.removeEventListener('online', onWindowWake);
            if (everySignal) {
                window.removeEventListener('focus', onWindowWake);
                document.removeEventListener('visibilitychange', onWindowWake);
            }
        };
    }, [enabled, signals, wake]);

    return wake;
};
