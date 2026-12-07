import { AgentToolError } from '@chatic/agent-tools';
import { readSession, readSessionDeviceId, sessionCommands } from '@chatic/runtime/api';

import type { RpcMethod } from './server';

type SessionSnapshot = ReturnType<typeof readSession>;

export const GUEST_METHOD = 'dou/session/guest';

export const isGuestSession = (
    session: Pick<SessionSnapshot, 'auth' | 'relayUser' | 'activeUser'> & { pairing?: { isPairedSession?: boolean } }
): boolean =>
    session.auth.isAuthenticated &&
    session.pairing?.isPairedSession !== true &&
    (session.relayUser ?? session.activeUser)?.['userRole'] === 'guest';

export interface GuestMethodOptions {
    login?: (deviceId: string) => Promise<unknown>;
    deviceId?: () => string;
    unconfiguredReason?: string;
}

export const guestMethods = ({
    login = deviceId => sessionCommands().loginGuestByDevice(deviceId),
    deviceId = readSessionDeviceId,
    unconfiguredReason,
}: GuestMethodOptions = {}): Record<string, RpcMethod> => {
    let running: Promise<unknown> | null = null;
    const answer = () => {
        const session = readSession();
        return { userId: session.context.identity.userId, guest: isGuestSession(session) };
    };
    return {
        [GUEST_METHOD]: async () => {
            if (readSession().auth.isAuthenticated) return answer();
            if (unconfiguredReason) throw new AgentToolError('guest_failed', unconfiguredReason);
            running ??= login(deviceId()).finally(() => (running = null));
            try {
                await running;
            } catch (error) {
                throw new AgentToolError(
                    'guest_failed',
                    error instanceof Error && error.message ? error.message : 'The guest sign-in failed.'
                );
            }
            return { ...answer(), guest: true };
        },
    };
};
