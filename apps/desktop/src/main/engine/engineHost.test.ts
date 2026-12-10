import { EventEmitter } from 'node:events';

import { createEngineHost, type EngineFork, type EngineVault } from './engineHost';

class FakeEngine extends EventEmitter {
    readonly posted: unknown[] = [];
    killed = false;
    postMessage(message: unknown): void {
        this.posted.push(message);
    }
    kill(): boolean {
        this.killed = true;
        this.emit('exit', 1);
        return true;
    }
    say(message: unknown): void {
        this.emit('message', message);
    }
}

const vaultOf = (values: Record<string, string> = {}) => {
    const vault = {
        get: jest.fn(async () => ({ status: 'available' as const, values: { ...values } })),
        save: jest.fn(async () => true),
        clear: jest.fn(async () => true),
    };
    return vault satisfies EngineVault;
};

const engines: FakeEngine[] = [];

afterEach(() => {
    engines.splice(0).forEach(engine => engine.emit('exit', 0));
});

const host = (
    vault: EngineVault = vaultOf(),
    options: { readyTimeoutMs?: number; stopGraceMs?: number; mcpProgram?: readonly string[] } = {}
) => {
    const engine = new FakeEngine();
    engines.push(engine);
    const fork = jest.fn<ReturnType<EngineFork>, Parameters<EngineFork>>(() => engine);
    const created = createEngineHost({
        fork,
        vault,
        modulePath: '/app/engine/engine.mjs',
        profile: '/data/engine',
        stage: 'dev',
        ...options,
    });
    return { engine, fork, host: created };
};

const flush = () => new Promise(resolve => setImmediate(resolve));

describe('createEngineHost', () => {
    it('starts the engine module with the stage and the profile', () => {
        const { fork, host: created } = host();
        void created.start();
        expect(fork).toHaveBeenCalledWith('/app/engine/engine.mjs', ['dev', '/data/engine']);
    });

    it('passes the program Claude runs for this engine after the stage and the profile', () => {
        const { fork, host: created } = host(vaultOf(), { mcpProgram: ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1'] });
        void created.start();
        expect(fork).toHaveBeenCalledWith('/app/engine/engine.mjs', [
            'dev',
            '/data/engine',
            '/usr/bin/env',
            'ELECTRON_RUN_AS_NODE=1',
        ]);
    });

    it('hands a second start the engine already starting instead of forking another', async () => {
        const { engine, fork, host: created } = host();
        const first = created.start();
        const second = created.start();
        expect(fork).toHaveBeenCalledTimes(1);
        expect(second).toBe(first);
        engine.say({ kind: 'status', status: 'serving', userId: 'u1', deviceId: 'd1' });
        await expect(second).resolves.toEqual({ status: 'serving', userId: 'u1', deviceId: 'd1' });
    });

    it('fails instead of throwing when the engine module cannot be started', async () => {
        const created = createEngineHost({
            fork: () => {
                throw new Error('missing module');
            },
            vault: vaultOf(),
            modulePath: '/missing/engine.mjs',
            profile: '/data/engine',
            stage: 'dev',
        });
        await expect(created.start()).resolves.toEqual({ status: 'failed', reason: 'exited' });
    });

    it('answers the engine vault reads, saves and clears from the device vault under the request id', async () => {
        const vault = vaultOf({ 'chatic-device-id': 'd1' });
        const { engine, host: created } = host(vault);
        void created.start();
        engine.say({ kind: 'vault', id: 1, op: 'read' });
        engine.say({ kind: 'vault', id: 2, op: 'save', set: { a: '1' }, remove: ['b'] });
        engine.say({ kind: 'vault', id: 3, op: 'clear' });
        await flush();
        expect(vault.save).toHaveBeenCalledWith({ a: '1' }, ['b']);
        expect(vault.clear).toHaveBeenCalled();
        expect(engine.posted).toEqual([
            { kind: 'vault', id: 1, result: { status: 'available', values: { 'chatic-device-id': 'd1' } } },
            { kind: 'vault', id: 2, result: true },
            { kind: 'vault', id: 3, result: true },
        ]);
    });

    it('drops a vault answer for an engine that exited while it was read', async () => {
        let finish: (read: { status: 'available'; values: Record<string, string> }) => void = () => undefined;
        const slow = { ...vaultOf(), get: () => new Promise<never>(resolve => (finish = resolve as never)) };
        const { engine, host: created } = host(slow as unknown as EngineVault);
        void created.start();
        const post = jest.spyOn(engine, 'postMessage').mockImplementation(() => {
            throw new Error('the engine is gone');
        });
        engine.emit('message', { kind: 'vault', id: 1, op: 'read' });
        engine.emit('exit', 1);
        finish({ status: 'available', values: {} });
        await flush();
        expect(post).not.toHaveBeenCalled();
    });

    it('refuses a malformed save without touching the vault', async () => {
        const vault = vaultOf();
        const { engine, host: created } = host(vault);
        void created.start();
        engine.say({ kind: 'vault', id: 7, op: 'save', set: { a: 1 }, remove: [] });
        await flush();
        expect(vault.save).not.toHaveBeenCalled();
        expect(engine.posted).toEqual([{ kind: 'vault', id: 7, result: false }]);
    });

    it('reads a vault that failed as unavailable, never as empty', async () => {
        const vault = vaultOf();
        vault.get.mockRejectedValue(new Error('io'));
        const { engine, host: created } = host(vault);
        void created.start();
        engine.say({ kind: 'vault', id: 1, op: 'read' });
        await flush();
        expect(engine.posted).toEqual([
            { kind: 'vault', id: 1, result: { status: 'unavailable', reason: 'error', values: {} } },
        ]);
    });

    it('reports the session the engine serves', async () => {
        const { engine, host: created } = host();
        const started = created.start();
        engine.say({ kind: 'status', status: 'serving', userId: 'u1', deviceId: 'd1' });
        await expect(started).resolves.toEqual({ status: 'serving', userId: 'u1', deviceId: 'd1' });
    });

    it('reports why the engine declined, and an unknown reason as unknown', async () => {
        const first = host();
        const declined = first.host.start();
        first.engine.say({ kind: 'status', status: 'declined', reason: 'not-moved' });
        await expect(declined).resolves.toEqual({ status: 'declined', reason: 'not-moved' });

        const second = host();
        const odd = second.host.start();
        second.engine.say({ kind: 'status', status: 'declined', reason: 'whatever' });
        await expect(odd).resolves.toEqual({ status: 'declined', reason: 'unknown' });
    });

    it('fails when the engine exits before it reports, and tells the exit listeners', async () => {
        const { engine, host: created } = host();
        const exits: number[] = [];
        created.onExit(code => exits.push(code));
        const started = created.start();
        engine.emit('exit', 3);
        await expect(started).resolves.toEqual({ status: 'failed', reason: 'exited' });
        expect(exits).toEqual([3]);
    });

    it('fails and ends the engine when it never reports', async () => {
        jest.useFakeTimers();
        try {
            const { engine, host: created } = host(vaultOf(), { readyTimeoutMs: 1_000 });
            const started = created.start();
            jest.advanceTimersByTime(1_000);
            await expect(started).resolves.toEqual({ status: 'failed', reason: 'timeout' });
            expect(engine.killed).toBe(true);
        } finally {
            jest.useRealTimers();
        }
    });

    it('asks the engine to stop, and ends it when it does not', () => {
        jest.useFakeTimers();
        try {
            const { engine, host: created } = host(vaultOf(), { stopGraceMs: 500 });
            void created.start();
            created.stop();
            expect(engine.posted).toEqual([{ kind: 'stop' }]);
            expect(engine.killed).toBe(false);
            jest.advanceTimersByTime(500);
            expect(engine.killed).toBe(true);
        } finally {
            jest.useRealTimers();
        }
    });

    it('resolves stop only once the engine has exited, and at once when none runs', async () => {
        const idle = host();
        await expect(idle.host.stop()).resolves.toBeUndefined();

        const { engine, host: created } = host(vaultOf(), { stopGraceMs: 10_000 });
        void created.start();
        let stopped = false;
        const stopping = created.stop().then(() => {
            stopped = true;
        });
        await flush();
        expect(stopped).toBe(false);
        engine.emit('exit', 0);
        await stopping;
        expect(stopped).toBe(true);
    });

    it('ignores the vault requests of an engine it no longer runs', async () => {
        const vault = vaultOf();
        const { engine, host: created } = host(vault);
        void created.start();
        engine.emit('exit', 1);
        engine.say({ kind: 'vault', id: 9, op: 'clear' });
        await flush();
        expect(vault.clear).not.toHaveBeenCalled();
        expect(engine.posted).toEqual([]);
    });
});
