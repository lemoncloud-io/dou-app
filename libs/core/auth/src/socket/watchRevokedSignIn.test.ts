import { AuthControllerImpl, InMemorySharedTimerScheduler } from '@lemoncloud/chatic-sockets-lib';

import { authIdRegistry } from './authIdRegistry';
import { bootstrapSocketConnection } from './bootstrapSocketConnection';
import type { ISocketManager, SocketBindingConfig } from '@chatic/transport/socket/types';
import { RELAY_SLOT } from '@chatic/transport/socket/utils/slotKey';
import type { SocketSessionDelegate } from './types';

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('@chatic/transport/socket/socketVerifyTrace', () => ({
    observeSocketVerify: jest.fn(() => () => undefined),
}));

const CONFIG: SocketBindingConfig = {
    url: 'wss://example.test/socket',
    deviceId: 'device-1',
    wssType: 'relay',
    cid: 'default',
};

const REVOKED = '403 NOT ALLOWED - session revoked @doPostVerifyTokenV2(hello/)';
const EXPIRES_IN = 60_000;

type Refusal = string | null;
type Message = { type: string; data?: unknown; error?: string };

const makeLink = (refusalOf: (type: string) => Refusal) => {
    const stateListeners = new Set<(event: { prev: string; next: string }) => void>();
    const messageListeners = new Set<(event: { message: Message }) => void>();
    const emit = (message: Message) => messageListeners.forEach(listener => listener({ message }));
    let holdAnswers = false;
    const held: Array<() => void> = [];
    const client = {
        state: 'idle',
        auth: undefined as unknown as AuthControllerImpl,
        onState: (listener: (event: { prev: string; next: string }) => void) => {
            stateListeners.add(listener);
            return () => stateListeners.delete(listener);
        },
        onMessage: (listener: (event: { message: Message }) => void) => {
            messageListeners.add(listener);
            return () => messageListeners.delete(listener);
        },
        request: (type: string) =>
            new Promise((resolve, reject) => {
                const refusal = refusalOf(type);
                const answer = () => {
                    if (type === 'auth.update') {
                        const data = refusal
                            ? { state: 'failed', error: refusal }
                            : { state: 'authenticated', expiresIn: EXPIRES_IN };
                        resolve(data);
                        emit({ type: 'auth.update:ok', data });
                    } else if (refusal) {
                        reject(new Error(refusal));
                        emit({ type: `${type}:error`, error: refusal });
                    } else {
                        const data = { Token: { identityToken: 'tok' }, expiresIn: EXPIRES_IN };
                        resolve(data);
                        emit({ type: `${type}:ok`, data });
                    }
                };
                if (holdAnswers) held.push(answer);
                else answer();
            }),
        send: () => undefined,
    };
    client.auth = new AuthControllerImpl({
        client: client as never,
        timerScheduler: new InMemorySharedTimerScheduler(),
        maxFailures: 3,
        refreshIntervalMs: 5 * 60_000,
    });
    return {
        client,
        hold: () => (holdAnswers = true),
        takeHeld: () => {
            const taken = held.splice(0);
            return () => taken.forEach(answer => answer());
        },
        release: () => {
            holdAnswers = false;
            held.splice(0).forEach(answer => answer());
        },
        connect: () => {
            const prev = client.state;
            client.state = 'connected';
            stateListeners.forEach(listener => listener({ prev, next: 'connected' }));
            emit({ type: 'device.save:ok' });
        },
    };
};

const boot = async (link: ReturnType<typeof makeLink>) => {
    const manager = {
        ensure: () => link.client,
        connect: async () => link.connect(),
        setAuthenticated: jest.fn(),
    } as unknown as ISocketManager;
    const delegate = {
        getAuthRegistration: jest.fn().mockResolvedValue({ token: 'tok', authId: 'aid' }),
        signAuth: jest.fn().mockResolvedValue({ signature: 'sig', current: 'now' }),
        commitRefreshedToken: jest.fn(),
        onAuthExpired: jest.fn(),
        onSignInRevoked: jest.fn(),
    } as unknown as jest.Mocked<Required<SocketSessionDelegate>>;
    const release = await bootstrapSocketConnection({ manager, config: CONFIG, delegate });
    return { delegate, release };
};

const settle = async (ms: number) => {
    await jest.advanceTimersByTimeAsync(ms);
};

describe('watchRevokedSignIn, installed by bootstrapSocketConnection, when the server revoked the sign-in', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        authIdRegistry.reset();
    });
    afterEach(() => jest.useRealTimers());

    it('reports the revoke from the first refused auth.update of a connection', async () => {
        const link = makeLink(() => REVOKED);
        const { delegate } = await boot(link);
        await settle(10);

        expect(delegate.onSignInRevoked).toHaveBeenCalledTimes(1);
        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.update');
        expect(delegate.onAuthExpired).not.toHaveBeenCalled();
    });

    it('reports the revoke from the next renewal of a connection that stays up', async () => {
        const link = makeLink(type => (type === 'auth.refresh' ? REVOKED : null));
        const { delegate } = await boot(link);
        await settle(10);
        expect(delegate.onSignInRevoked).not.toHaveBeenCalled();

        await settle(EXPIRES_IN);

        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.refresh');
    });

    it('reports a revoke that follows an ambiguous failure', async () => {
        const link = makeLink(type => (type === 'auth.refresh' ? REVOKED : '503 SERVICE UNAVAILABLE - busy'));
        const { delegate } = await boot(link);
        await settle(5_000);

        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.refresh');
    });

    it.each(['503 SERVICE UNAVAILABLE - busy', '403 NOT ALLOWED - invalid sign @refreshAccessToken(aid)'])(
        'never reports %s as a revoke',
        async refusal => {
            const link = makeLink(() => refusal);
            const { delegate } = await boot(link);
            await settle(20_000);

            expect(delegate.onSignInRevoked).not.toHaveBeenCalled();
        }
    );

    describe('when a newer sign-in replaced the refused one', () => {
        const signInAgain = (
            link: ReturnType<typeof makeLink>,
            delegate: jest.Mocked<Required<SocketSessionDelegate>>
        ) => {
            delegate.getAuthRegistration.mockResolvedValue({ token: 'tok-next', authId: 'aid-next' } as never);
            link.client.auth.register({
                token: 'tok-next',
                authId: 'aid-next',
                sign: async () => ({ signature: 'sig', current: 'now' }),
            });
        };

        it.each([
            ['is accepted', null, 'authenticated'],
            ['failed for another reason', '503 SERVICE UNAVAILABLE - busy', 'failed'],
        ])('ignores a late refresh refusal while the new one %s', async (_case, nextRefusal, state) => {
            let refusal: Refusal = null;
            const link = makeLink(() => refusal);
            const { delegate } = await boot(link);
            await settle(10);

            refusal = REVOKED;
            link.hold();
            const late = link.client.auth.refresh().catch(() => undefined);
            await settle(10);
            const releaseLate = link.takeHeld();
            refusal = nextRefusal;
            void link.client.auth.logout().catch(() => undefined);
            signInAgain(link, delegate);
            link.release();
            await settle(10);
            expect(link.client.auth.state).toBe(state);

            releaseLate();
            await late;
            await settle(10);

            expect(delegate.onSignInRevoked).not.toHaveBeenCalled();
        });

        it('ignores the unanswered handshake of the one it replaced', async () => {
            let refusal: Refusal = REVOKED;
            const link = makeLink(() => refusal);
            link.hold();
            const { delegate } = await boot(link);
            await settle(10);

            refusal = null;
            signInAgain(link, delegate);
            link.release();
            await settle(5_000);

            expect(delegate.onSignInRevoked).not.toHaveBeenCalled();
            expect(link.client.auth.state).toBe('authenticated');
        });

        it('ignores a refusal that arrives after the store took the new one, before the socket did', async () => {
            const link = makeLink(() => REVOKED);
            link.hold();
            const { delegate } = await boot(link);
            delegate.getAuthRegistration.mockResolvedValue({ token: 'tok-next', authId: 'aid-next' } as never);
            link.release();
            await settle(10);

            expect(delegate.onSignInRevoked).not.toHaveBeenCalled();
        });
    });

    it('asks once more with auth.update when a renewal says the device was unlinked, then reports it', async () => {
        const asked: string[] = [];
        let isUnlinked = false;
        const link = makeLink(type => {
            asked.push(type);
            return isUnlinked ? '403 NOT ALLOWED - device unlinked @auth.refresh(conn)' : null;
        });
        const { delegate } = await boot(link);
        await settle(10);
        isUnlinked = true;
        asked.length = 0;

        await settle(EXPIRES_IN * 0.8 + 100);

        expect(asked.slice(0, 2)).toEqual(['auth.refresh', 'auth.update']);
        expect(delegate.onSignInRevoked).toHaveBeenCalledTimes(1);
        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.update');
    });

    it('asks only once per sign-in, so an unlinked device whose token also expired still ends', async () => {
        const asked: string[] = [];
        const link = makeLink(type => {
            asked.push(type);
            return type === 'auth.refresh'
                ? '403 NOT ALLOWED - device unlinked @auth.refresh(conn)'
                : '.exp[1] is invalid - expired!';
        });
        const { delegate } = await boot(link);
        await settle(5_000);

        expect(asked.slice(0, 4)).toEqual(['auth.update', 'auth.refresh', 'auth.update', 'auth.refresh']);
        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.refresh');
    });

    it('reports the revoke that a place switch is refused with', async () => {
        const link = makeLink(type => (type === 'auth.switch' ? REVOKED : null));
        const { delegate } = await boot(link);
        await settle(10);

        await expect(link.client.auth.switch('user@site')).rejects.toThrow('auth.switch failed');
        await settle(10);

        expect(delegate.onSignInRevoked).toHaveBeenCalledWith(RELAY_SLOT, 'auth.switch');
    });

    it('says nothing once the slot was released', async () => {
        const link = makeLink(() => REVOKED);
        const { delegate, release } = await boot(link);
        release();
        await settle(10);

        expect(delegate.onSignInRevoked).not.toHaveBeenCalled();
    });
});
