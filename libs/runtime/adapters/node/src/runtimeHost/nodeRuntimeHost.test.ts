import type { RuntimeEngine } from '@chatic/runtime/engine';

import { createNodeRuntimeHost, engineIsSignedIn } from './nodeRuntimeHost';

const fakeEngine = (signedIn: boolean) => {
    let authenticated = signedIn;
    const listeners = new Set<() => void>();
    const engine = {
        session: {
            snapshot: () => ({ auth: { isAuthenticated: authenticated } }),
            subscribe: (listener: () => void) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        },
    } as unknown as RuntimeEngine;
    return {
        engine,
        listeners,
        sign: (next: boolean) => {
            authenticated = next;
            listeners.forEach(listener => listener());
        },
    };
};

const settledWithin = async <T>(promise: Promise<T>): Promise<T | 'pending'> =>
    Promise.race([promise, new Promise<'pending'>(resolve => setTimeout(() => resolve('pending'), 10))]);

const engineWith = (snapshot: Record<string, unknown>) =>
    ({ session: { snapshot: () => snapshot } }) as unknown as RuntimeEngine;

describe('engineIsSignedIn', () => {
    it('counts a signed-in person and the device guest the desktop app starts as', () => {
        const person = { userRole: 'user' };
        const guest = { userRole: 'guest' };
        const authenticated = { auth: { isAuthenticated: true } };
        expect(engineIsSignedIn(engineWith({ ...authenticated, relayUser: person, activeUser: person }))).toBe(true);
        expect(engineIsSignedIn(engineWith({ ...authenticated, relayUser: null, activeUser: null }))).toBe(true);
        expect(engineIsSignedIn(engineWith({ ...authenticated, relayUser: guest, activeUser: null }))).toBe(true);
        expect(engineIsSignedIn(engineWith({ ...authenticated, relayUser: null, activeUser: guest }))).toBe(true);
        expect(engineIsSignedIn(engineWith({ auth: { isAuthenticated: false }, relayUser: person }))).toBe(false);
    });

    it('counts the device a phone approved, whose relay user stays the guest', () => {
        const guest = { userRole: 'guest' };
        const paired = { isPairedSession: true };
        const waiting = { isPairedSession: false };
        const authenticated = { auth: { isAuthenticated: true } };
        expect(
            engineIsSignedIn(engineWith({ ...authenticated, relayUser: guest, activeUser: guest, pairing: paired }))
        ).toBe(true);
        expect(
            engineIsSignedIn(engineWith({ ...authenticated, relayUser: guest, activeUser: null, pairing: waiting }))
        ).toBe(true);
        expect(
            engineIsSignedIn(engineWith({ auth: { isAuthenticated: false }, relayUser: guest, pairing: paired }))
        ).toBe(false);
    });
});

describe('createNodeRuntimeHost', () => {
    it('holds nothing and hands out no engine before one is attached', async () => {
        const host = createNodeRuntimeHost();
        expect(host.engine()).toBeNull();
        expect(host.holdsSession()).toBe(false);
        expect(await settledWithin(host.start())).toBe('pending');
    });

    it('hands out a signed-in engine at once and holds the session', async () => {
        const host = createNodeRuntimeHost();
        const { engine } = fakeEngine(true);
        host.attach(engine);
        expect(host.holdsSession()).toBe(true);
        expect(await host.start()).toBe(engine);
    });

    it('starts late: a signed-out engine is handed out once it signs in, to every waiter', async () => {
        const host = createNodeRuntimeHost();
        const fake = fakeEngine(false);
        host.attach(fake.engine);
        const first = host.start();
        const second = host.start();
        expect(second).toBe(first);
        expect(await settledWithin(first)).toBe('pending');

        fake.sign(true);

        expect(await first).toBe(fake.engine);
        expect(host.holdsSession()).toBe(true);
    });

    it('tells hold listeners when the engine signs in and out', () => {
        const host = createNodeRuntimeHost();
        const fake = fakeEngine(false);
        const seen: boolean[] = [];
        host.onHoldChange(held => seen.push(held));
        host.attach(fake.engine);
        fake.sign(true);
        fake.sign(true);
        fake.sign(false);
        expect(seen).toEqual([true, false]);
    });

    it('ends the session for its listeners and reads the hold again first', () => {
        const host = createNodeRuntimeHost();
        const fake = fakeEngine(true);
        host.attach(fake.engine);
        const ended = jest.fn(() => expect(host.holdsSession()).toBe(false));
        host.onSessionEnded(ended);

        fake.sign(false);
        host.endSession(new URLSearchParams({ reason: 'logout' }));

        expect(ended).toHaveBeenCalledWith(new URLSearchParams({ reason: 'logout' }));
    });

    it('keeps telling other listeners when one throws, and reports it', () => {
        const onError = jest.fn();
        const host = createNodeRuntimeHost({ onError });
        const after = jest.fn();
        host.onSessionEnded(() => {
            throw new Error('boom');
        });
        host.onSessionEnded(after);
        host.endSession(new URLSearchParams());
        expect(after).toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith('ended', expect.any(Error));
    });

    it('lets go of the engine and the hold when detached', () => {
        const host = createNodeRuntimeHost();
        const fake = fakeEngine(true);
        const detach = host.attach(fake.engine);
        detach();
        expect(host.engine()).toBeNull();
        expect(host.holdsSession()).toBe(false);
        expect(fake.listeners.size).toBe(0);
    });

    it('treats a session it cannot read as not held', () => {
        const onError = jest.fn();
        const host = createNodeRuntimeHost({
            onError,
            holdsSession: () => {
                throw new Error('unreadable');
            },
        });
        host.attach(fakeEngine(true).engine);
        expect(host.holdsSession()).toBe(false);
        expect(onError).toHaveBeenCalledWith('hold', expect.any(Error));
    });
});
