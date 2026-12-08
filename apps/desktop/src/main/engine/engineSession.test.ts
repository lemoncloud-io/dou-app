import { createEngineSession, type EngineSessionDeps } from './engineSession';
import type { EngineOutcome } from './engineHost';
import type { LinkOutcome, RuntimeLink } from './runtimeLink';

const serving: EngineOutcome = { status: 'serving', userId: 'u1', deviceId: 'd1' };

const fakeLink = (
    reply: (type: string, data: unknown) => LinkOutcome = type => ({
        ok: true,
        reply: { type: `On${type}`, success: true, data: {} },
    })
) => {
    const forwarded: [string, unknown][] = [];
    let closed = false;
    const link: RuntimeLink = {
        forward: async (type, data) => {
            forwarded.push([type, data]);
            return reply(type, data);
        },
        close: () => {
            closed = true;
        },
    };
    return { link, forwarded, closed: () => closed };
};

const setup = (overrides: Partial<EngineSessionDeps> = {}) => {
    const exits: ((code: number) => void)[] = [];
    const starts: EngineOutcome[] = [];
    const calls = { start: 0, stop: 0, backup: 0, connect: 0, reload: 0 };
    const linked = fakeLink();
    let next: EngineOutcome[] = [serving];
    const deps: EngineSessionDeps = {
        host: {
            start: async () => {
                calls.start += 1;
                const outcome = next.shift() ?? serving;
                starts.push(outcome);
                return outcome;
            },
            stop: async () => {
                calls.stop += 1;
            },
            onExit: listener => {
                exits.push(listener);
                return () => undefined;
            },
        },
        backup: async () => {
            calls.backup += 1;
            return true;
        },
        connect: async () => {
            calls.connect += 1;
            return linked.link;
        },
        reloadPage: () => {
            calls.reload += 1;
        },
        contracts: [1],
        wait: async ms => {
            if (ms >= 5_000) await new Promise(() => undefined);
        },
        restartDelaysMs: [10, 20],
        ...overrides,
    };
    const session = createEngineSession(deps);
    return {
        session,
        calls,
        linked,
        exit: (code = 1) => exits.forEach(listener => listener(code)),
        queue: (...outcomes: EngineOutcome[]) => {
            next = outcomes;
        },
    };
};

describe('createEngineSession', () => {
    it('offers the session without starting the engine, and says it is not held yet', () => {
        const { session, calls } = setup();
        expect(session.offer()).toEqual({ sessionOwner: 'native', contracts: [1], held: false });
        expect(calls.start).toBe(0);
    });

    it('starts the engine on the first hello, after the vault backup, and forwards the hello to it', async () => {
        const { session, calls, linked } = setup();
        const answer = await session.answer('RuntimeHello', { contracts: [1] });
        expect(calls).toMatchObject({ backup: 1, start: 1, connect: 1 });
        expect(linked.forwarded).toEqual([['RuntimeHello', { contracts: [1] }]]);
        expect(answer).toEqual({ ok: true, reply: { type: 'OnRuntimeHello', success: true, data: {} } });
        expect(session.offer().held).toBe(true);
        expect(session.decision()).toBe('native');
    });

    it('starts the engine once when hellos arrive together, and answers every hello of the launch alike', async () => {
        const { session, calls } = setup();
        const [first, second] = await Promise.all([
            session.answer('RuntimeHello', {}),
            session.answer('RuntimeHello', {}),
        ]);
        const third = await session.answer('RuntimeHello', {});
        expect(calls.start).toBe(1);
        expect([first, second, third].every(answer => answer.ok)).toBe(true);
    });

    it('leaves the session to the page when the backup fails, without starting the engine', async () => {
        const { session, calls } = setup({ backup: async () => false });
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(calls.start).toBe(0);
        expect(session.decision()).toBe('web');
    });

    it('leaves the session to the page when the engine declines, and keeps that answer for the launch', async () => {
        const { session, calls, queue } = setup();
        queue({ status: 'declined', reason: 'not-moved' });
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(calls.start).toBe(1);
        expect(session.refusesPageVaultWrites()).toBe(false);
    });

    it('stops a serving engine it cannot reach and leaves the session to the page', async () => {
        const { session, calls } = setup({ connect: async () => null });
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(calls.stop).toBe(1);
    });

    it('refuses the page vault writes while the engine holds the session', async () => {
        const { session } = setup();
        expect(session.refusesPageVaultWrites()).toBe(false);
        await session.answer('RuntimeHello', {});
        expect(session.refusesPageVaultWrites()).toBe(true);
    });

    it('forwards the other runtime requests to the engine once it holds the session, and answers NOT_FOUND before', async () => {
        const { session, linked } = setup();
        await expect(session.answer('FetchSessionOwner', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        await session.answer('RuntimeHello', {});
        await session.answer('RuntimeCall', { method: 'x' });
        expect(linked.forwarded.map(([type]) => type)).toEqual(['RuntimeHello', 'RuntimeCall']);
    });

    it('hands the session back when a page that ignored the offer reads the vault, and stops the engine first', async () => {
        const { session, calls, linked } = setup();
        await session.answer('RuntimeHello', {});
        session.pageLoading();
        await session.beforePageVaultRead();
        expect(calls.stop).toBe(1);
        expect(linked.closed()).toBe(true);
        expect(session.decision()).toBe('web');
        expect(session.refusesPageVaultWrites()).toBe(false);
    });

    it('keeps the engine when the page that said hello on this load reads the vault', async () => {
        const { session, calls } = setup();
        await session.answer('RuntimeHello', {});
        await session.beforePageVaultRead();
        expect(calls.stop).toBe(0);
        expect(session.decision()).toBe('native');
    });

    it('restarts an engine that went away and reloads the page so it says hello again', async () => {
        const { session, calls, exit } = setup();
        await session.answer('RuntimeHello', {});
        exit(1);
        await new Promise(resolve => setImmediate(resolve));
        expect(calls.start).toBe(2);
        expect(calls.connect).toBe(2);
        expect(calls.reload).toBe(1);
        expect(session.decision()).toBe('native');
    });

    it('gives the session back to the page after the restarts fail, and reloads it', async () => {
        const { session, calls, exit, queue } = setup();
        await session.answer('RuntimeHello', {});
        queue({ status: 'failed', reason: 'exited' }, { status: 'failed', reason: 'exited' });
        exit(1);
        await new Promise(resolve => setImmediate(resolve));
        expect(calls.start).toBe(3);
        expect(session.decision()).toBe('web');
        expect(calls.reload).toBe(1);
    });

    it('does not restart an engine it stopped itself', async () => {
        const { session, calls, exit } = setup();
        await session.answer('RuntimeHello', {});
        await session.stop();
        exit(0);
        await new Promise(resolve => setImmediate(resolve));
        expect(calls.start).toBe(1);
    });

    it('passes the engine pushes to its listeners', async () => {
        let push: ((type: 'OnRuntimeEvent' | 'OnRuntimeSessionChanged', data: unknown) => void) | undefined;
        const linked = fakeLink();
        const { session } = setup({
            connect: async options => {
                push = options.onPush;
                return linked.link;
            },
        });
        const seen: unknown[] = [];
        session.onPush((type, data) => seen.push([type, data]));
        await session.answer('RuntimeHello', {});
        push?.('OnRuntimeEvent', { seq: 1 });
        expect(seen).toEqual([['OnRuntimeEvent', { seq: 1 }]]);
    });

    it('starts again and reloads the page when the socket drops while the engine still runs', async () => {
        let dropped: (() => void) | undefined;
        const { session, calls } = setup({
            connect: async options => {
                calls.connect += 1;
                dropped = options.onClose;
                return fakeLink().link;
            },
        });
        await session.answer('RuntimeHello', {});
        dropped?.();
        await new Promise(resolve => setImmediate(resolve));
        expect(calls.stop).toBe(1);
        expect(calls.start).toBe(2);
        expect(calls.reload).toBe(1);
        expect(session.decision()).toBe('native');
    });

    it('gives the session to the page when an engine keeps exiting right after it serves', async () => {
        const { session, calls, exit } = setup({ now: () => 0 });
        await session.answer('RuntimeHello', {});
        for (let round = 0; round < 4; round += 1) {
            exit(1);
            await new Promise(resolve => setImmediate(resolve));
        }
        expect(calls.start).toBe(4);
        expect(session.decision()).toBe('web');
        expect(calls.reload).toBe(4);
    });

    it('makes a second vault read wait until the engine has stopped, and refuses writes meanwhile', async () => {
        let finishStop: (() => void) | undefined;
        const { session } = setup({
            host: {
                start: async () => serving,
                stop: () =>
                    new Promise<void>(resolve => {
                        finishStop = resolve;
                    }),
                onExit: () => () => undefined,
            },
        });
        await session.answer('RuntimeHello', {});
        session.pageLoading();
        let secondDone = false;
        const first = session.beforePageVaultRead();
        const second = session.beforePageVaultRead().then(() => {
            secondDone = true;
        });
        await new Promise(resolve => setImmediate(resolve));
        expect(secondDone).toBe(false);
        expect(session.refusesPageVaultWrites()).toBe(true);
        finishStop?.();
        await Promise.all([first, second]);
        expect(secondDone).toBe(true);
        expect(session.refusesPageVaultWrites()).toBe(false);
    });

    it('refuses the page vault writes while the engine is starting', async () => {
        let serve: ((outcome: EngineOutcome) => void) | undefined;
        const { session } = setup({
            host: {
                start: () =>
                    new Promise<EngineOutcome>(resolve => {
                        serve = resolve;
                    }),
                stop: async () => undefined,
                onExit: () => () => undefined,
            },
        });
        const hello = session.answer('RuntimeHello', {});
        await new Promise(resolve => setImmediate(resolve));
        expect(session.refusesPageVaultWrites()).toBe(true);
        serve?.(serving);
        await hello;
    });

    it('stops an engine that did not serve before it leaves the session to the page', async () => {
        const order: string[] = [];
        const { session } = setup({
            host: {
                start: async () => ({ status: 'failed', reason: 'timeout' }),
                stop: async () => {
                    order.push('stop');
                },
                onExit: () => () => undefined,
            },
        });
        await session.answer('RuntimeHello', {});
        order.push(session.decision());
        expect(order).toEqual(['stop', 'web']);
    });

    it('says the session is held while the engine is starting', async () => {
        let serve: ((outcome: EngineOutcome) => void) | undefined;
        const { session } = setup({
            host: {
                start: () =>
                    new Promise<EngineOutcome>(resolve => {
                        serve = resolve;
                    }),
                stop: async () => undefined,
                onExit: () => () => undefined,
            },
        });
        const hello = session.answer('RuntimeHello', {});
        await new Promise(resolve => setImmediate(resolve));
        expect(session.offer().held).toBe(true);
        serve?.(serving);
        await hello;
    });

    it('starts no engine once it has been stopped', async () => {
        const { session, calls } = setup();
        await session.stop();
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(calls.start).toBe(0);
    });

    it('leaves the session to the page when the takeover throws', async () => {
        const { session } = setup({
            backup: async () => {
                throw new Error('io');
            },
        });
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(session.decision()).toBe('web');
        expect(session.refusesPageVaultWrites()).toBe(false);
    });

    it('hands the session to the page on request, stopping the engine, so a failed update install keeps working', async () => {
        const { session, calls } = setup();
        await session.answer('RuntimeHello', {});
        await session.handBack();
        expect(calls.stop).toBe(1);
        expect(session.decision()).toBe('web');
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: false, code: 'NOT_FOUND' });
    });

    it('answers a hello RUNTIME_STARTING when the takeover runs long, and serves the hello after it', async () => {
        let serve: ((outcome: EngineOutcome) => void) | undefined;
        let elapse: (() => void) | undefined;
        const { session } = setup({
            host: {
                start: () =>
                    new Promise<EngineOutcome>(resolve => {
                        serve = resolve;
                    }),
                stop: async () => undefined,
                onExit: () => () => undefined,
            },
            wait: ms =>
                new Promise<void>(resolve => {
                    if (ms >= 5_000) elapse = resolve;
                }),
        });
        const first = session.answer('RuntimeHello', {});
        await new Promise(resolve => setImmediate(resolve));
        elapse?.();
        await expect(first).resolves.toMatchObject({ ok: false, code: 'RUNTIME_STARTING' });
        serve?.(serving);
        await new Promise(resolve => setImmediate(resolve));
        await expect(session.answer('RuntimeHello', {})).resolves.toMatchObject({ ok: true });
    });
});
