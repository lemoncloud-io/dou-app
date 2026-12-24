import { logger } from '@chatic/logger';

import { Coalescer } from '../utils/coalescer';
import { canRefreshThroughSocket, getAuthSnapshot } from './authStatus';
import type { SocketAuthSnapshot } from './authStatus';
import { getSocketManager, RELAY_SLOT } from '@chatic/transport';
import type { ISocketManager } from '@chatic/transport';

const RESULT_MEMO_MS = 3_000;

export const RELAY_HANDSHAKE_WAIT_MS = 10_000;

const coalescer = new Coalescer<boolean>({ memoMs: RESULT_MEMO_MS });

let lastVerdictHandshaking = false;
let resetCount = 0;

const SETTLED_WITHOUT_VERIFY: ReadonlySet<string> = new Set(['failed', 'disconnected']);

const isHandshakingOnLiveLink = (snapshot: SocketAuthSnapshot): boolean =>
    snapshot.status === 'handshaking' &&
    snapshot.transport === 'connected' &&
    !SETTLED_WITHOUT_VERIFY.has(snapshot.controller ?? '');

export interface RequestRelaySessionRefreshDeps {
    manager?: ISocketManager;
}

export const resetRelayRefreshCoalescing = (): void => {
    coalescer.reset();
    resetCount += 1;
    lastVerdictHandshaking = false;
};

class RelayRefreshAttempt {
    private readonly startedAfterResets = resetCount;

    constructor(private readonly deps: RequestRelaySessionRefreshDeps) {}

    async run(): Promise<boolean> {
        const manager = this.deps.manager ?? getSocketManager();

        let snapshot = getAuthSnapshot(RELAY_SLOT, { manager });
        if (isHandshakingOnLiveLink(snapshot)) {
            await manager.waitUntilSlotVerified(RELAY_SLOT, RELAY_HANDSHAKE_WAIT_MS);
            snapshot = getAuthSnapshot(RELAY_SLOT, { manager });
        }
        if (this.startedAfterResets === resetCount) lastVerdictHandshaking = snapshot.status === 'handshaking';
        if (!canRefreshThroughSocket(snapshot.status)) {
            logger.warn('SOCKET', '[requestRelaySessionRefresh] relay cannot carry a refresh right now', {
                data: {
                    status: snapshot.status,
                    transport: snapshot.transport,
                    controller: snapshot.controller,
                },
            });
            return false;
        }

        const auth = manager.getClient(RELAY_SLOT)?.auth;
        if (!auth) return false;

        try {
            await auth.refresh();
            return true;
        } catch (error) {
            logger.warn('SOCKET', '[requestRelaySessionRefresh] relay socket refresh failed', { error });
            return false;
        }
    }
}

export const requestRelaySessionRefresh = (deps: RequestRelaySessionRefreshDeps = {}): Promise<boolean> => {
    if (lastVerdictHandshaking && (deps.manager ?? getSocketManager()).isSlotVerified(RELAY_SLOT)) {
        coalescer.forgetResult();
    }
    return coalescer.run(() => new RelayRefreshAttempt(deps).run());
};
