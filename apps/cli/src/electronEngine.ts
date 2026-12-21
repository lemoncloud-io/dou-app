import { readSession } from '@chatic/runtime/api';
import { cacheMemory, judgeShellVault, readShellVaultDeviceId, storageShellVault } from '@chatic/runtime-node';
import type { NodeWebSocketConstructor, ShellVaultDecline } from '@chatic/runtime-node';
import type { KeyValueStore } from '@chatic/storage-compose';
import { memoryStore } from '@chatic/storage-memory';
import { NativeSecureStore } from '@chatic/storage-vault-bridge';
import type { NativeReadResult, NativeStorageChannel, NativeStore } from '@chatic/storage-vault-bridge';
import { WebSocket } from 'undici';

import { createBootNode } from './boot';
import type { CliIo } from './cli';
import { SERVING_LINE } from './commands/serve';
import { runMain } from './runMain';
import type { RunMainOptions } from './runMain';
import { builtPresets, missingServer, stageEnv } from './stage/presets';
import type { Env, Presets, Stage } from './stage/presets';

export type EngineDecline = ShellVaultDecline | 'no-server' | 'signed-out';

export type EngineStatus =
    | { kind: 'status'; status: 'serving'; userId: string | null; deviceId: string | null }
    | { kind: 'status'; status: 'declined'; reason: EngineDecline };

type VaultOp = { op: 'read' } | { op: 'save'; set: Record<string, string>; remove: string[] } | { op: 'clear' };

export type EngineVaultRequest = { kind: 'vault'; id: number } & VaultOp;

export interface ParentPortLike {
    on(event: 'message', listener: (event: { data: unknown }) => void): void;
    postMessage(message: unknown): void;
}

export interface EngineAccount {
    signedIn: boolean;
    userId: string | null;
    deviceId: string | null;
}

export const desktopServerName = (stage: Stage): string => (stage === 'prod' ? 'dou-desktop' : 'dou-desktop-dev');

export interface ElectronEngineOptions {
    port: ParentPortLike;
    stage: Stage;
    profile: string;
    io: CliIo;
    env?: Env;
    presets?: Presets;
    readAccount?: (vault: KeyValueStore) => EngineAccount;
    run?: (argv: string[], io: CliIo, options: RunMainOptions) => Promise<number>;
    secretStore?: (channel: NativeStorageChannel) => NativeStore;
    mcpProgram?: readonly string[];
}

const vaultStore = (channel: NativeStorageChannel): NativeStore =>
    new NativeSecureStore({ channel, fallback: memoryStore() });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const UNREADABLE: NativeReadResult = { status: 'unavailable', reason: 'error', values: {} };

const asReadResult = (value: unknown): NativeReadResult => {
    if (!isRecord(value) || (value['status'] !== 'available' && value['status'] !== 'unavailable')) return UNREADABLE;
    const values = value['values'];
    if (!isRecord(values) || !Object.values(values).every(entry => typeof entry === 'string')) return UNREADABLE;
    return value as unknown as NativeReadResult;
};

export const parentVaultChannel = (port: ParentPortLike): NativeStorageChannel => {
    let sequence = 0;
    const waiting = new Map<number, (result: unknown) => void>();
    port.on('message', ({ data }) => {
        if (!isRecord(data) || data['kind'] !== 'vault' || typeof data['id'] !== 'number') return;
        const settle = waiting.get(data['id']);
        waiting.delete(data['id']);
        settle?.(data['result']);
    });
    const ask = (op: VaultOp): Promise<unknown> =>
        new Promise(resolve => {
            sequence += 1;
            waiting.set(sequence, resolve);
            const request: EngineVaultRequest = { kind: 'vault', id: sequence, ...op };
            port.postMessage(request);
        });
    return {
        read: async () => asReadResult(await ask({ op: 'read' })),
        save: async (set, remove) => (await ask({ op: 'save', set, remove: [...remove] })) === true,
        clear: async () => (await ask({ op: 'clear' })) === true,
    };
};

const runtimeAccount = (vault: KeyValueStore): EngineAccount => {
    const session = readSession();
    return {
        signedIn: session.auth.isAuthenticated,
        userId: session.context.identity.userId ?? null,
        deviceId: readShellVaultDeviceId(vault),
    };
};

const serverMissing = (stage: Stage, presets: Presets, env: Env): boolean => {
    try {
        return missingServer(stageEnv({ stage, presets, processEnv: env }), stage) !== undefined;
    } catch {
        return true;
    }
};

export const runElectronEngine = async ({
    port,
    stage,
    profile,
    io,
    env = process.env,
    presets = builtPresets(),
    readAccount = runtimeAccount,
    run = runMain,
    secretStore = vaultStore,
    mcpProgram,
}: ElectronEngineOptions): Promise<number> => {
    const report = (status: EngineStatus): void => port.postMessage(status);
    const decline = (reason: EngineDecline): number => {
        report({ kind: 'status', status: 'declined', reason });
        return 0;
    };
    if (serverMissing(stage, presets, env)) return decline('no-server');
    const controller = new AbortController();
    port.on('message', ({ data }) => {
        if (isRecord(data) && data['kind'] === 'stop') controller.abort();
    });
    const secret = secretStore(parentVaultChannel(port));
    const declined = judgeShellVault(await secret.hydrate());
    if (declined) return decline(declined);
    if (controller.signal.aborted) return 0;
    const out = (line: string): void => {
        if (line !== SERVING_LINE) return io.out(line);
        const account = readAccount(secret);
        if (!account.signedIn) {
            decline('signed-out');
            controller.abort();
            return;
        }
        report({ kind: 'status', status: 'serving', userId: account.userId, deviceId: account.deviceId });
    };
    try {
        return await run(
            [...(stage === 'dev' ? ['--dev'] : []), '--profile', profile, 'serve'],
            { out, err: io.err },
            {
                boot: createBootNode({
                    storage: directory => storageShellVault(secret, directory),
                    db: () => cacheMemory,
                    WebSocket: WebSocket as unknown as NodeWebSocketConstructor,
                }),
                signal: controller.signal,
                push: false,
                serverName: desktopServerName(stage),
                ...(mcpProgram ? { mcpProgram } : {}),
            }
        );
    } finally {
        await secret.flush().catch(() => undefined);
    }
};
