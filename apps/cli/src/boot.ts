import { mkdirSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { createWebEnvAdapter } from '@chatic/config';
import { adoptSessionDeviceId } from '@chatic/runtime/api';
import {
    authNode,
    cacheSqlite,
    createNodeRuntimeHost,
    defineRuntime,
    foregroundNode,
    headlessModules,
    hostNode,
    nodeHostFacts,
    pushModule,
    startRuntime,
    storageFile,
} from '@chatic/runtime-node';
import type { ClosableNodeAdapter, NodeAdapter, NodeRuntimeHost, NodeWebSocketConstructor } from '@chatic/runtime-node';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { startCloudNames } from './cloudNames';
import { startConnection } from './connection';
import { createEngineNet, faultTransportNode } from './net/engineNet';
import type { EngineNet } from './net/engineNet';
import { installHttpFaults } from './net/faultHttp';
import { cliDeviceName } from './deviceName';
import { claimStage, nodeDataDirectory, readProfileDeviceId } from './profile';
import type { Stage } from './stage/presets';

export const USER_AGENT = 'dou-cli/0.0.1';

export interface Booted {
    stop(): Promise<void>;
    engine?: RuntimeEngine | null;
    runtime?: NodeRuntimeHost;
    net?: EngineNet;
}

export interface BootOptions {
    profile: string;
    stage?: Stage;
    writeLine: (line: string) => void;
    env?: Record<string, string | undefined>;
    sockets?: boolean;
}

export type Boot = (options: BootOptions) => Promise<Booted>;

export const readEnvFile = (path: string): Record<string, string | undefined> => parseEnv(readFileSync(path, 'utf8'));

export interface NodeBootDeps {
    storage?: (directory: string) => NodeAdapter<'storage'>;
    db?: (directory: string) => ClosableNodeAdapter<'db'>;
    WebSocket?: NodeWebSocketConstructor;
}

export const createBootNode =
    ({ storage = storageFile, db = cacheSqlite, WebSocket }: NodeBootDeps = {}): Boot =>
    async ({ profile, stage, writeLine, env = process.env, sockets = false }) => {
        if (stage) claimStage(profile, stage);
        const directory = nodeDataDirectory(profile);
        mkdirSync(directory, { recursive: true });
        const values: Record<string, string | undefined> = { VITE_ENV: 'dev', ...env };
        const runtime = createNodeRuntimeHost();
        const net = createEngineNet(stage, values);
        const removeHttpFaults = net.net.state().allowed ? installHttpFaults(net.net) : undefined;
        const dbAdapter = db(directory);
        const started = await startRuntime(
            defineRuntime({
                name: 'dou-cli',
                facts: nodeHostFacts({ userAgent: USER_AGENT, deviceName: cliDeviceName() }),
                modules: [...headlessModules(), pushModule()],
                ports: {
                    storage: { default: storage(directory) },
                    transport: { default: faultTransportNode(net, WebSocket) },
                    auth: { default: authNode({ leaveToHome: params => runtime.endSession(params) }) },
                    db: { default: dbAdapter },
                    foreground: { default: foregroundNode },
                },
                host: hostNode({ writeLine }),
                config: { env: createWebEnvAdapter(name => values[name]) },
            })
        ).catch(async (error: unknown) => {
            removeHttpFaults?.();
            await dbAdapter.close?.();
            throw error;
        });
        const profileDeviceId = readProfileDeviceId(profile);
        if (started.engine && profileDeviceId) adoptSessionDeviceId(profileDeviceId);
        const detach = started.engine ? runtime.attach(started.engine) : undefined;
        const stopConnection = sockets && started.engine ? startConnection(started.engine) : undefined;
        const stopCloudNames = stopConnection ? startCloudNames() : undefined;
        return {
            engine: started.engine,
            runtime,
            net,
            stop: async () => {
                stopCloudNames?.();
                stopConnection?.();
                detach?.();
                removeHttpFaults?.();
                await dbAdapter.close?.();
            },
        };
    };

export const bootNode: Boot = createBootNode();
