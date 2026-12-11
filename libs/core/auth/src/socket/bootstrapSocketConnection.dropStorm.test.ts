import { AuthControllerImpl, InMemorySharedTimerScheduler } from '@lemoncloud/chatic-sockets-lib';

import { authIdRegistry } from './authIdRegistry';
import { bootstrapSocketConnection } from './bootstrapSocketConnection';
import type { ISocketManager, SocketBindingConfig } from '@chatic/transport/socket/types';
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

type Answer = 'authenticated' | 'failed' | 'hold';

const makeLink = (answer: () => Answer) => {
    const stateListeners = new Set<(event: { prev: string; next: string }) => void>();
    const messageListeners = new Set<(event: { message: { type: string } }) => void>();
    const inFlight: Array<(error: Error) => void> = [];
    const client = {
        state: 'idle',
        auth: undefined as unknown as AuthControllerImpl,
        onState: (listener: (event: { prev: string; next: string }) => void) => {
            stateListeners.add(listener);
            return () => stateListeners.delete(listener);
        },
        onMessage: (listener: (event: { message: { type: string } }) => void) => {
            messageListeners.add(listener);
            return () => messageListeners.delete(listener);
        },
        request: (type: string) =>
            new Promise((resolve, reject) => {
                if (client.state !== 'connected') return reject(new Error('503 SOCKET NOT CONNECTED'));
                const verdict = type.startsWith('auth.') ? answer() : 'authenticated';
                if (verdict === 'hold') return inFlight.push(reject);
                if (type.endsWith('.update')) return resolve({ state: verdict });
                if (verdict === 'failed') return reject(new Error('403 NOT ALLOWED'));
                return resolve({ Token: { identityToken: 'tok' } });
            }),
        send: () => undefined,
    };
    const setState = (next: string) => {
        const prev = client.state;
        client.state = next;
        stateListeners.forEach(listener => listener({ prev, next }));
    };
    client.auth = new AuthControllerImpl({
        client: client as never,
        timerScheduler: new InMemorySharedTimerScheduler(),
        maxFailures: 3,
        refreshIntervalMs: 5 * 60_000,
    });
    return {
        client,
        connect: () => {
            setState('connected');
            messageListeners.forEach(listener => listener({ message: { type: 'device.save:ok' } }));
        },
        drop: () => {
            const rejects = inFlight.splice(0);
            setState('closed');
            rejects.forEach(reject => reject(new Error('499 CLIENT CLOSED REQUEST - socket closed')));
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
    } as unknown as jest.Mocked<SocketSessionDelegate>;
    await bootstrapSocketConnection({ manager, config: CONFIG, delegate });
    return delegate;
};

const settle = async (ms: number) => {
    await jest.advanceTimersByTimeAsync(ms);
};

describe('bootstrapSocketConnection with the SDK auth controller under socket drops', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        authIdRegistry.reset();
    });
    afterEach(() => jest.useRealTimers());

    it('keeps a session whose handshakes keep getting cut by drops, and authenticates once the link holds', async () => {
        let dropping = true;
        const link = makeLink(() => (dropping ? 'hold' : 'authenticated'));
        const delegate = await boot(link);

        for (let drop = 0; drop < 40; drop += 1) {
            await settle(100);
            link.drop();
            await settle(600);
            link.connect();
        }
        dropping = false;
        link.drop();
        await settle(100);
        link.connect();
        await settle(100);

        expect(delegate.onAuthExpired).not.toHaveBeenCalled();
        expect(link.client.auth.state).toBe('authenticated');
    });

    it('does not end the session when auth expires on reauth timers while the socket stays closed', async () => {
        let dropping = true;
        const link = makeLink(() => (dropping ? 'hold' : 'authenticated'));
        const delegate = await boot(link);

        await settle(300);
        link.drop();
        await settle(20_000);

        expect(link.client.auth.state).toBe('expired');
        expect(delegate.onAuthExpired).not.toHaveBeenCalled();

        dropping = false;
        link.connect();
        await settle(100);

        expect(link.client.auth.state).toBe('authenticated');
    });

    it('still reaches the terminal expiry when the server keeps refusing on a connection that stays up', async () => {
        const link = makeLink(() => 'failed');
        const delegate = await boot(link);

        await settle(20_000);

        expect(link.client.auth.state).toBe('expired');
        expect(delegate.onAuthExpired).toHaveBeenCalledTimes(1);
    });
});
