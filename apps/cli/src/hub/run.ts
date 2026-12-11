import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';

import { defaultConnectEnv, disconnectProfile, profileKey } from '../connect/claude';
import { disconnectCodex } from '../connect/codex';
import { wakeEngine } from '../commands/mcp';
import type { CliIo } from '../cli';
import { stopEngine } from '../engine/control';
import { isStopped, serviceServes, stopAgent } from '../service/agent';
import type { ServiceHost } from '../service/host';
import { stableProgram } from '../service/launchd';
import type { Stage } from '../stage/presets';
import { engineStarter, waitForEngine } from './engineStart';
import type { Wake } from './engineStart';
import { createHub } from './hub';
import { removeFolder, rootsFor, stageFolders } from './profiles';

const versionOf = (): string => process.env.DOU_BUILD_VERSION || '0.0.0-dev';
const SERVICE_WAIT_MS = 15_000;

export interface HubRunOptions {
    io: CliIo;
    host: ServiceHost;
    input: Readable;
    output: Writable;
    profile: string;
    stage: Stage;
}

export const serviceWake =
    (host: ServiceHost, stage: Stage, home: string): Wake =>
    async dir => {
        const ours = profileKey(dir) === profileKey(home) || serviceServes(host, stage, dir);
        if (!ours) return 'none';
        const woken = await wakeEngine(host, { profile: dir, stage }).catch(() => 'none' as const);
        if (woken === 'stopped') return 'stopped';
        if (woken === 'kickstarted' || woken === 'started' || woken === 'waiting') {
            return (await waitForEngine(dir, SERVICE_WAIT_MS)) ? 'woken' : 'none';
        }
        return 'none';
    };

export const runHub = async ({ io, host, input, output, profile, stage }: HubRunOptions): Promise<number> => {
    const roots = rootsFor(host.home, stage);
    const starter = engineStarter({
        program: () => stableProgram(host.execPath, host.argv1, host.platform),
        stage,
        studioCandidates: () => [profile, ...stageFolders(roots)],
        stopped: isStopped,
        wake: serviceWake(host, stage, profile),
    });
    if (isStopped(profile)) io.err(`DoU is stopped for ${profile}. Run: dou start`);
    let closed = false;
    output.on('error', () => {
        closed = true;
    });
    const hub = createHub({
        roots,
        home: profile,
        version: versionOf(),
        starter,
        send: line => {
            if (!closed) output.write(`${line}\n`);
        },
        remove: async dir => {
            const env = defaultConnectEnv();
            await disconnectProfile(env, dir).catch(() => []);
            await disconnectCodex(env, dir).catch(() => undefined);
            removeFolder(dir);
        },
        stop: dir =>
            stopEngine(dir, {
                serves: serviceServes(host, stage, dir),
                stopService: () => stopAgent(host, stage),
            }),
    });
    const lines = createInterface({ input, crlfDelay: Infinity });
    lines.on('line', line => {
        if (line.trim()) void hub.handle(line);
    });
    await new Promise<void>(resolve => lines.once('close', () => resolve()));
    hub.dispose();
    return 0;
};
