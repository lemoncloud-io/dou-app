import type { AgentEngineState } from '@chatic/host-desktop';

import type { EngineHost, EngineOutcome } from './engineHost';
import type { SessionDecision } from './engineSession';

type HostPart = Pick<EngineHost, 'start' | 'stop' | 'onExit'>;

export interface EngineStateTracker {
    host: HostPart;
    log: (event: string) => void;
    state: (decision: SessionDecision) => AgentEngineState;
}

const LOGGED_REASONS: Readonly<Record<string, string>> = {
    'engine.gave_up': 'gave-up',
    'engine.unreachable': 'unreachable',
    'engine.backup_failed': 'backup-failed',
    'engine.released_to_page': 'released',
    'engine.takeover_failed': 'failed',
};

export const trackEngineState = (host: HostPart): EngineStateTracker => {
    let outcome: EngineOutcome | null = null;
    let logged: string | null = null;
    let recovering = false;
    return {
        host: {
            start: async () => {
                const result = await host.start();
                outcome = result;
                if (result.status === 'serving') logged = null;
                return result;
            },
            stop: () => host.stop(),
            onExit: listener => host.onExit(listener),
        },
        log: event => {
            if (event === 'engine.lost') recovering = true;
            if (event === 'engine.restarted' || event === 'engine.gave_up') recovering = false;
            const reason = LOGGED_REASONS[event];
            if (reason) logged = reason;
        },
        state: decision => {
            if (decision === 'native') return recovering ? { kind: 'starting' } : { kind: 'serving' };
            if (decision !== 'web') return { kind: 'starting' };
            if (logged) return { kind: 'page', reason: logged };
            if (outcome && outcome.status !== 'serving') return { kind: 'page', reason: outcome.reason };
            return { kind: 'page', reason: 'unknown' };
        },
    };
};
