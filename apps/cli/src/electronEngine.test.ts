import { MemoryStore } from '@chatic/storage-memory';
import { storageShellVault } from '@chatic/runtime-node';
import { isNativeStore, NativeSecureStore, type NativeStore } from '@chatic/storage-vault-bridge';

import { SERVING_LINE } from './commands/serve';
import {
    desktopServerName,
    parentVaultChannel,
    runElectronEngine,
    type ElectronEngineOptions,
    type ParentPortLike,
} from './electronEngine';

const RELAY = 'chatic-relay-token';
const DEVICE = 'chatic-device-id';
const MOVED = 'chatic-plain-session-in-vault';

const fakeMain = (initial: Record<string, string> | null) => {
    const vault = { ...(initial ?? {}) };
    const sent: unknown[] = [];
    const listeners: ((event: { data: unknown }) => void)[] = [];
    const deliver = (data: unknown) => listeners.forEach(listener => listener({ data }));
    const port: ParentPortLike = {
        on: (_event, listener) => {
            listeners.push(listener);
        },
        postMessage: message => {
            sent.push(message);
            const request = message as {
                kind: string;
                id: number;
                op: string;
                set?: Record<string, string>;
                remove?: string[];
            };
            if (request.kind !== 'vault') return;
            const answer = (): unknown => {
                if (request.op === 'read') {
                    return initial === null
                        ? { status: 'unavailable', reason: 'locked', values: {} }
                        : { status: 'available', values: { ...vault } };
                }
                if (request.op === 'save') {
                    Object.assign(vault, request.set);
                    request.remove?.forEach(key => delete vault[key]);
                    return true;
                }
                Object.keys(vault).forEach(key => delete vault[key]);
                return true;
            };
            queueMicrotask(() => deliver({ kind: 'vault', id: request.id, result: answer() }));
        },
    };
    const statuses = () => sent.filter(message => (message as { kind: string }).kind === 'status');
    const writes = () =>
        sent.filter(message => {
            const { kind, op } = message as { kind: string; op?: string };
            return kind === 'vault' && op !== 'read';
        });
    return { port, vault, statuses, writes, deliver };
};

const moved = { [MOVED]: '1', [RELAY]: '{"id":"u1"}', [DEVICE]: 'd-page' };
const serverEnv = { VITE_DOU_ENDPOINT: 'https://dou.example' };

const engine = (port: ParentPortLike, overrides: Partial<ElectronEngineOptions> = {}) => {
    const calls: { argv: string[]; push: boolean | undefined }[] = [];
    const options: ElectronEngineOptions = {
        port,
        stage: 'dev',
        profile: '/profile/engine',
        io: { out: () => undefined, err: () => undefined },
        env: serverEnv,
        presets: {},
        readAccount: () => ({ signedIn: true, userId: 'u1', deviceId: 'd-page' }),
        run: async (argv, io, runOptions) => {
            calls.push({ argv, push: runOptions.push });
            io.out(SERVING_LINE);
            return 0;
        },
        ...overrides,
    };
    return { options, calls };
};

describe('parentVaultChannel', () => {
    it('reads, saves and clears the vault through the main process', async () => {
        const main = fakeMain({ a: '1' });
        const channel = parentVaultChannel(main.port);
        expect(await channel.read()).toEqual({ status: 'available', values: { a: '1' } });
        expect(await channel.save({ b: '2' }, ['a'])).toBe(true);
        expect(main.vault).toEqual({ b: '2' });
        expect(await channel.clear()).toBe(true);
        expect(main.vault).toEqual({});
    });

    it('reads an answer that is not a vault snapshot as unavailable', async () => {
        const listeners: ((event: { data: unknown }) => void)[] = [];
        const port: ParentPortLike = {
            on: (_event, listener) => {
                listeners.push(listener);
            },
            postMessage: message => {
                const { id } = message as { id: number };
                queueMicrotask(() =>
                    listeners.forEach(listener => listener({ data: { kind: 'vault', id, result: 'nope' } }))
                );
            },
        };
        expect(await parentVaultChannel(port).read()).toEqual({ status: 'unavailable', reason: 'error', values: {} });
    });
});

describe('runElectronEngine', () => {
    it('serves the session it read from the vault, without push, and reports who holds it', async () => {
        const main = fakeMain(moved);
        const { options, calls } = engine(main.port);
        expect(await runElectronEngine(options)).toBe(0);
        expect(calls).toEqual([{ argv: ['--dev', '--profile', '/profile/engine', 'serve'], push: false }]);
        expect(main.statuses()).toEqual([{ kind: 'status', status: 'serving', userId: 'u1', deviceId: 'd-page' }]);
    });

    it('hands serve the program that registers this engine with Claude', async () => {
        const main = fakeMain(moved);
        const seen: (readonly string[] | undefined)[] = [];
        const mcpProgram = ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1', '/A/DoU', '/A/engine/main.mjs'];
        const { options } = engine(main.port, {
            mcpProgram,
            run: async (_argv, io, runOptions) => {
                seen.push(runOptions.mcpProgram);
                io.out(SERVING_LINE);
                return 0;
            },
        });
        await runElectronEngine(options);
        expect(seen).toEqual([mcpProgram]);
    });

    it('names its registrations after the desktop app and its stage', async () => {
        const main = fakeMain(moved);
        const seen: (string | undefined)[] = [];
        const { options } = engine(main.port, {
            run: async (_argv, io, runOptions) => {
                seen.push(runOptions.serverName);
                io.out(SERVING_LINE);
                return 0;
            },
        });
        await runElectronEngine(options);
        expect(seen).toEqual(['dou-desktop-dev']);
        expect(desktopServerName('prod')).toBe('dou-desktop');
    });

    it('declines a vault that was reset', async () => {
        const main = fakeMain(moved);
        const { options, calls } = engine(main.port);
        const read = main.port.postMessage;
        main.port.postMessage = message => {
            const request = message as { kind: string; id: number; op: string };
            if (request.kind === 'vault' && request.op === 'read') {
                queueMicrotask(() =>
                    main.deliver({
                        kind: 'vault',
                        id: request.id,
                        result: { status: 'available', reset: true, values: moved },
                    })
                );
                return;
            }
            read(message);
        };
        await runElectronEngine(options);
        expect(calls).toEqual([]);
        expect(main.statuses()).toEqual([{ kind: 'status', status: 'declined', reason: 'vault-reset' }]);
        expect(main.writes()).toEqual([]);
    });

    it.each([
        ['not-moved', { [RELAY]: '{"id":"u1"}' }],
        ['no-session', { [MOVED]: '1' }],
        ['vault-unavailable', null],
    ] as const)('declines with %s, never boots and leaves the vault as it was', async (reason, values) => {
        const main = fakeMain(values);
        const seed = { ...main.vault };
        const { options, calls } = engine(main.port);
        expect(await runElectronEngine(options)).toBe(0);
        expect(calls).toEqual([]);
        expect(main.statuses()).toEqual([{ kind: 'status', status: 'declined', reason }]);
        expect(main.writes()).toEqual([]);
        expect(main.vault).toEqual(seed);
    });

    it('declines when the build has no server for the stage, so it never signs the page out', async () => {
        const main = fakeMain(moved);
        const { options, calls } = engine(main.port, { env: {} });
        await runElectronEngine(options);
        expect(calls).toEqual([]);
        expect(main.statuses()).toEqual([{ kind: 'status', status: 'declined', reason: 'no-server' }]);
        expect(main.writes()).toEqual([]);
    });

    it('declines and stops serving when the runtime came up signed out', async () => {
        const main = fakeMain(moved);
        let aborted = false;
        const { options } = engine(main.port, {
            readAccount: () => ({ signedIn: false, userId: null, deviceId: 'd-page' }),
            run: async (_argv, io, runOptions) => {
                io.out(SERVING_LINE);
                aborted = runOptions.signal?.aborted ?? false;
                return 0;
            },
        });
        await runElectronEngine(options);
        expect(aborted).toBe(true);
        expect(main.statuses()).toEqual([{ kind: 'status', status: 'declined', reason: 'signed-out' }]);
        expect(main.writes()).toEqual([]);
    });

    it('waits for the vault to confirm the writes made while serving before it ends', async () => {
        const main = fakeMain(moved);
        const post = main.port.postMessage;
        main.port.postMessage = message => {
            const request = message as { kind: string; op?: string };
            if (request.kind === 'vault' && request.op === 'save') {
                setTimeout(() => post(message), 20);
                return;
            }
            post(message);
        };
        let store: NativeStore | undefined;
        const { options } = engine(main.port, {
            secretStore: channel => (store = new NativeSecureStore({ channel, fallback: new MemoryStore() })),
            run: async (_argv, io) => {
                io.out(SERVING_LINE);
                store?.set(RELAY, '{"id":"u1","rotated":true}');
                return 0;
            },
        });
        await runElectronEngine(options);
        expect(main.vault[RELAY]).toBe('{"id":"u1","rotated":true}');
    });

    it('still waits for the vault when serve fails', async () => {
        const main = fakeMain(moved);
        const post = main.port.postMessage;
        main.port.postMessage = message => {
            const request = message as { kind: string; op?: string };
            if (request.kind === 'vault' && request.op === 'save') {
                setTimeout(() => post(message), 20);
                return;
            }
            post(message);
        };
        let store: NativeStore | undefined;
        const { options } = engine(main.port, {
            secretStore: channel => (store = new NativeSecureStore({ channel, fallback: new MemoryStore() })),
            run: async () => {
                store?.set(RELAY, '{"id":"u1","rotated":true}');
                throw new Error('serve failed');
            },
        });
        await expect(runElectronEngine(options)).rejects.toThrow('serve failed');
        expect(main.vault[RELAY]).toBe('{"id":"u1","rotated":true}');
    });

    it('never boots when the main process asks it to stop while it reads the vault', async () => {
        const main = fakeMain(moved);
        const post = main.port.postMessage;
        main.port.postMessage = message => {
            const request = message as { kind: string; op?: string };
            if (request.kind === 'vault' && request.op === 'read') main.deliver({ kind: 'stop' });
            post(message);
        };
        const { options, calls } = engine(main.port);
        expect(await runElectronEngine(options)).toBe(0);
        expect(calls).toEqual([]);
        expect(main.writes()).toEqual([]);
    });

    it('stops serving when the main process asks', async () => {
        const main = fakeMain(moved);
        let signal: AbortSignal | undefined;
        const { options } = engine(main.port, {
            run: async (_argv, io, runOptions) => {
                signal = runOptions.signal;
                io.out(SERVING_LINE);
                main.deliver({ kind: 'stop' });
                return 0;
            },
        });
        await runElectronEngine(options);
        expect(signal?.aborted).toBe(true);
    });
});

describe("the engine's sign-out over the shell vault", () => {
    it('sends the shell a clear, then saves the device id and the moved mark back', async () => {
        const calls: unknown[] = [];
        const channel = {
            read: async () => ({
                status: 'available' as const,
                values: { [MOVED]: '1', [RELAY]: 'r', [DEVICE]: 'd1', 'chatic-delegator-id': 'g1' },
            }),
            save: async (set: Record<string, string>, remove: string[]) => {
                calls.push({ save: set, remove });
                return true;
            },
            clear: async () => {
                calls.push('clear');
                return true;
            },
        };
        const vault = new NativeSecureStore({ channel, fallback: new MemoryStore() });
        await vault.hydrate();
        const ports = await storageShellVault(vault, '/nonexistent').create({} as never);
        expect(isNativeStore(ports.secret)).toBe(true);
        expect((ports.secret as NativeStore).status).toBe('available');

        ports.secret.clear();
        await (ports.secret as NativeStore).flush();

        expect(calls).toEqual(['clear', { save: { [MOVED]: '1', [DEVICE]: 'd1' }, remove: [] }]);
        expect(ports.secret.get('chatic-delegator-id')).toBeNull();
    });
});
