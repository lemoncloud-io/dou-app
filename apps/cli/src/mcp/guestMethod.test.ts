import { AgentToolError } from '@chatic/agent-tools';
import { initAppRuntime, resetRuntimeEngine } from '@chatic/runtime/api';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { GUEST_METHOD, guestMethods, isGuestSession } from './guestMethod';

type Session = { auth: { isAuthenticated: boolean }; userId: string | null; role?: string };

const useSession = (session: () => Session) =>
    initAppRuntime({
        session: {
            snapshot: () => {
                const now = session();
                return {
                    auth: now.auth,
                    context: { activeServer: { kind: 'relay' }, identity: { userId: now.userId } },
                    relayUser: now.role ? { id: now.userId, userRole: now.role } : null,
                    activeUser: null,
                };
            },
        },
    } as unknown as RuntimeEngine);

describe('dou/session/guest', () => {
    afterEach(() => resetRuntimeEngine());

    it('signs the device guest in when the engine holds no session', async () => {
        let current: Session = { auth: { isAuthenticated: false }, userId: null };
        useSession(() => current);
        const login = jest.fn(async () => {
            current = { auth: { isAuthenticated: true }, userId: 'g1', role: 'guest' };
        });
        const methods = guestMethods({ login, deviceId: () => 'device-1' });

        await expect(methods[GUEST_METHOD]({})).resolves.toEqual({ userId: 'g1', guest: true });
        expect(login).toHaveBeenCalledWith('device-1');
    });

    it('leaves a held session as it is and says whether it is a guest', async () => {
        useSession(() => ({ auth: { isAuthenticated: true }, userId: 'u1', role: 'user' }));
        const login = jest.fn();
        await expect(guestMethods({ login, deviceId: () => 'd' })[GUEST_METHOD]({})).resolves.toEqual({
            userId: 'u1',
            guest: false,
        });
        expect(login).not.toHaveBeenCalled();
    });

    it('runs one guest sign-in for calls that come together', async () => {
        let current: Session = { auth: { isAuthenticated: false }, userId: null };
        useSession(() => current);
        let finish: () => void = () => undefined;
        const login = jest.fn(
            () =>
                new Promise<void>(resolve => {
                    finish = () => {
                        current = { auth: { isAuthenticated: true }, userId: 'g1', role: 'guest' };
                        resolve();
                    };
                })
        );
        const methods = guestMethods({ login, deviceId: () => 'd' });
        const both = Promise.all([methods[GUEST_METHOD]({}), methods[GUEST_METHOD]({})]);
        await Promise.resolve();
        finish();
        await expect(both).resolves.toHaveLength(2);
        expect(login).toHaveBeenCalledTimes(1);
    });

    it('answers guest_failed when the sign-in fails, and tries again on the next call', async () => {
        useSession(() => ({ auth: { isAuthenticated: false }, userId: null }));
        const login = jest.fn().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error(''));
        const methods = guestMethods({ login, deviceId: () => 'd' });
        await expect(methods[GUEST_METHOD]({})).rejects.toMatchObject({ code: 'guest_failed', message: 'offline' });
        await expect(methods[GUEST_METHOD]({})).rejects.toBeInstanceOf(AgentToolError);
        expect(login).toHaveBeenCalledTimes(2);
    });

    it('answers guest_failed without a server to sign in to', async () => {
        useSession(() => ({ auth: { isAuthenticated: false }, userId: null }));
        const login = jest.fn();
        await expect(
            guestMethods({ login, unconfiguredReason: 'No DoU server is set.' })[GUEST_METHOD]({})
        ).rejects.toMatchObject({ code: 'guest_failed' });
        expect(login).not.toHaveBeenCalled();
    });
});

describe('isGuestSession', () => {
    it('is a guest only while signed in as one', () => {
        const auth = (isAuthenticated: boolean) => ({ isAuthenticated, isInitialized: true, error: null });
        expect(isGuestSession({ auth: auth(true), relayUser: { userRole: 'guest' }, activeUser: null })).toBe(true);
        expect(isGuestSession({ auth: auth(true), relayUser: { userRole: 'user' }, activeUser: null })).toBe(false);
        expect(isGuestSession({ auth: auth(false), relayUser: { userRole: 'guest' }, activeUser: null })).toBe(false);
        expect(isGuestSession({ auth: auth(true), relayUser: null, activeUser: { userRole: 'guest' } })).toBe(true);
        expect(
            isGuestSession({
                auth: auth(true),
                relayUser: { userRole: 'guest' },
                activeUser: null,
                pairing: { isPairedSession: true },
            })
        ).toBe(false);
    });
});
