import { AuthControllerImpl, InMemorySharedTimerScheduler } from '@lemoncloud/chatic-sockets-lib';

import { authIdRegistry } from './authIdRegistry';
import { reauthenticateActiveSocket } from './reauthenticateActiveSocket';
import type { ISocketManager } from '@chatic/transport/socket/types';

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const CLOUD_SLOT = 'cloud-1' as never;
const sign = async () => ({ signature: 'sig', current: 'now' });

interface Asked {
    type: string;
    token?: string;
    authId?: string;
}
type Answer = { afterMs: number; value?: unknown; error?: string };

const AUTHENTICATED = { state: 'authenticated', expiresIn: 86_400_000 };

const makeLink = (answerOf: (asked: Asked) => Answer) => {
    const asked: Asked[] = [];
    const stateListeners = new Set<(event: { prev: string; next: string }) => void>();
    let connection = { user: null as string | null, rejectPending: [] as Array<() => void> };
    const moveTo = (next: string) => {
        const prev = client.state;
        client.state = next;
        stateListeners.forEach(listener => listener({ prev, next }));
    };
    const client = {
        state: 'connected',
        auth: undefined as unknown as AuthControllerImpl,
        onState: (listener: (event: { prev: string; next: string }) => void) => {
            stateListeners.add(listener);
            return () => stateListeners.delete(listener);
        },
        onMessage: () => () => undefined,
        send: () => undefined,
        disconnect: jest.fn(async () => {
            connection.rejectPending.forEach(reject => reject());
            moveTo('closed');
        }),
        connect: jest.fn(async () => {
            connection = { user: null, rejectPending: [] };
            moveTo('connected');
            (client.auth as unknown as { start(): void }).start();
        }),
        request: (type: string, data: Omit<Asked, 'type'>) =>
            new Promise((resolve, reject) => {
                const mine = connection;
                asked.push({ type, ...data });
                mine.rejectPending.push(() => reject(new Error('socket closed')));
                const { afterMs, value, error } = answerOf({ type, ...data });
                setTimeout(() => {
                    if (error) return reject(new Error(error));
                    if (value === AUTHENTICATED) mine.user = data.token ?? null;
                    resolve(value);
                }, afterMs);
            }),
    };
    client.auth = new AuthControllerImpl({
        client: client as never,
        timerScheduler: new InMemorySharedTimerScheduler(),
        maxFailures: 3,
        refreshIntervalMs: 5 * 60_000,
        refreshSafetyRatio: 0.8,
    } as never);
    let isBound = true;
    const manager = {
        getClient: () => (isBound ? client : null),
        isSlotVerified: () => client.auth.state === 'authenticated',
        setAuthenticated: () => undefined,
    } as unknown as ISocketManager;
    const signInAsOwner = () =>
        reauthenticateActiveSocket({
            manager,
            delegate: {
                getAuthRegistration: async () => ({ token: 'owner-token', authId: 'owner-auth' }),
                signAuth: sign,
            },
            slot: CLOUD_SLOT,
        });
    return { client, unbind: () => (isBound = false), asked, serverUser: () => connection.user, signInAsOwner };
};

describe('reauthenticateActiveSocket while the previous identity is still being verified', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        authIdRegistry.reset();
    });
    afterEach(() => jest.useRealTimers());

    it.each([
        ['first', 100],
        ['last', 3_000],
    ])('ends on the new identity when the server finishes the old request %s', async (_order, guestMs) => {
        const link = makeLink(({ token }) => ({
            afterMs: token === 'guest-token' ? guestMs : 200,
            value: AUTHENTICATED,
        }));
        link.client.auth.register({ token: 'guest-token', authId: 'guest-auth', sign });
        await jest.advanceTimersByTimeAsync(50);

        await link.signInAsOwner();
        await jest.advanceTimersByTimeAsync(10_000);

        expect(link.asked.map(({ token }) => token)).toEqual(['guest-token', 'owner-token']);
        expect(link.serverUser()).toBe('owner-token');
        expect(link.client.auth.state).toBe('authenticated');
        link.client.auth.stop();
    });

    it('keeps retrying when the old identity left a refresh in flight and the new request fails once', async () => {
        let ownerUpdates = 0;
        const link = makeLink(({ type, token, authId }) => {
            if (type === 'auth.refresh') {
                return authId === 'guest-auth'
                    ? { afterMs: 8_000, value: { Token: { identityToken: 'guest-next' } } }
                    : { afterMs: 10, value: { Token: { identityToken: 'owner-next' }, expiresIn: 86_400_000 } };
            }
            if (token === 'guest-token') return { afterMs: 10, value: { state: 'failed' } };
            ownerUpdates += 1;
            return ownerUpdates === 1 ? { afterMs: 10, error: '503' } : { afterMs: 10, value: AUTHENTICATED };
        });
        link.client.auth.register({ token: 'guest-token', authId: 'guest-auth', sign });
        await jest.advanceTimersByTimeAsync(2_000);
        expect(link.asked.at(-1)?.type).toBe('auth.refresh');

        await link.signInAsOwner();
        await jest.advanceTimersByTimeAsync(30_000);

        expect(link.client.auth.state).toBe('authenticated');
        expect(link.client.auth.token).toMatch(/^owner-/);
        link.client.auth.stop();
    });

    it('opens nothing when the slot was torn down while the old connection closed', async () => {
        const link = makeLink(() => ({ afterMs: 1_000, value: AUTHENTICATED }));
        link.client.auth.register({ token: 'guest-token', authId: 'guest-auth', sign });
        await jest.advanceTimersByTimeAsync(50);
        link.client.disconnect.mockImplementationOnce(async () => {
            link.unbind();
        });

        await link.signInAsOwner();

        expect(link.client.connect).not.toHaveBeenCalled();
        link.client.auth.stop();
    });

    it('does not reconnect a verified connection', async () => {
        const link = makeLink(() => ({ afterMs: 10, value: AUTHENTICATED }));
        link.client.auth.register({ token: 'guest-token', authId: 'guest-auth', sign });
        await jest.advanceTimersByTimeAsync(100);

        await link.signInAsOwner();
        await jest.advanceTimersByTimeAsync(100);

        expect(link.client.disconnect).not.toHaveBeenCalled();
        expect(link.serverUser()).toBe('owner-token');
        link.client.auth.stop();
    });
});
