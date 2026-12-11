import { existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import type { Readable, Writable } from 'node:stream';

import type { CliIo } from '../cli';
import { bridgeMcp, NOT_RUNNING_WAIT_MS, PIPE_WAIT_MS, reachMcp } from '../mcp/pipe';
import { endpointFile } from '../mcp/paths';
import { socketPathProblem } from '../mcp/socket';
import { isStopped, serviceLoaded, startAgent, wakeWindows } from '../service/agent';
import type { ServiceHost } from '../service/host';
import {
    findPlistsForProfile,
    isLoaded,
    labelOfPlist,
    launchAgentsDir,
    plistPath,
    serviceLabel,
} from '../service/launchd';
import { claimStage, resolveProfile } from '../profile';
import type { Stage } from '../stage/presets';

export interface McpTarget {
    profile: string;
    stage: Stage;
}

export interface McpPipeOptions extends McpTarget {
    io: CliIo;
    host: ServiceHost;
    input: Readable;
    output: Writable;
    waitMs?: number;
}

export type Wake = 'kickstarted' | 'started' | 'waiting' | 'none' | 'stopped' | { failed: string };

export const stoppedMessage = (profile: string): string => `DoU is stopped for ${profile}. Run: dou start`;

const loaded = (host: ServiceHost, label: string): Promise<boolean> => isLoaded(host.exec, host.uid, label);

const startFresh = async (host: ServiceHost, { profile, stage }: McpTarget): Promise<Wake> => {
    try {
        claimStage(profile, stage);
    } catch (error) {
        return { failed: error instanceof Error ? error.message : String(error) };
    }
    const started = await startAgent(host, { profile, stage });
    if (started.ok) return 'started';
    return (await serviceLoaded(host, stage)) === true ? 'waiting' : { failed: started.message };
};

const wakeOnWindows = async (host: ServiceHost, target: McpTarget): Promise<Wake> => {
    const woken = await wakeWindows(host, target.profile);
    if (woken !== 'missing') return woken;
    if ((await serviceLoaded(host, target.stage)) === true) return 'none';
    return startFresh(host, target);
};

export const wakeEngine = async (host: ServiceHost, { profile, stage }: McpTarget): Promise<Wake> => {
    if (host.platform !== 'darwin' && host.platform !== 'win32') return 'none';
    if (isStopped(profile)) return 'stopped';
    if (host.platform === 'win32') return wakeOnWindows(host, { profile, stage });
    const label = serviceLabel(stage);
    const plist = plistPath(host.home, stage);
    const serving = findPlistsForProfile(launchAgentsDir(host.home), profile);
    const existing = serving.includes(plist) ? plist : serving[0];
    if (existing !== undefined) {
        const own = labelOfPlist(existing);
        if (!(await loaded(host, own))) return 'waiting';
        const result = await host.exec('/bin/launchctl', ['kickstart', `gui/${host.uid}/${own}`]);
        return result.code === 0 ? 'kickstarted' : { failed: result.stderr.trim() || `exit ${result.code}` };
    }
    if (existsSync(plist) || (await loaded(host, label))) return 'none';
    return startFresh(host, { profile, stage });
};

export interface ReachEngineOptions extends McpTarget {
    io: CliIo;
    host: ServiceHost;
    waitMs?: number;
}

export const reachEngine = async ({
    io,
    host,
    profile,
    stage,
    waitMs = PIPE_WAIT_MS,
}: ReachEngineOptions): Promise<Socket | null> => {
    const file = endpointFile(profile, 'mcp');
    const tooLong = host.platform === 'win32' ? null : socketPathProblem(file);
    if (tooLong) {
        io.err(tooLong);
        return null;
    }
    if (existsSync(file)) {
        const first = await reachMcp(profile, 0);
        if ('socket' in first) return first.socket;
    }
    let wait = waitMs;
    const woken = await wakeEngine(host, { profile, stage });
    if (woken === 'stopped') {
        io.err(stoppedMessage(profile));
        return null;
    }
    if (typeof woken === 'object') io.err(`The background service did not start: ${woken.failed}`);
    if (woken === 'none' || typeof woken === 'object') wait = Math.min(waitMs, NOT_RUNNING_WAIT_MS);
    const reached = await reachMcp(profile, wait);
    if ('failed' in reached) {
        io.err(reached.failed);
        return null;
    }
    return reached.socket;
};

export const mcpPipe = async ({ input, output, ...target }: McpPipeOptions): Promise<number> => {
    const socket = await reachEngine(target);
    return socket ? bridgeMcp(socket, input, output) : 1;
};

export interface McpArgs {
    profile: string;
    stage: Stage;
    hub: boolean;
}

export const mcpArgs = (argv: string[]): McpArgs | null => {
    let profile: string | undefined;
    let dev = false;
    let command = false;
    let hub = false;
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index] ?? '';
        if (arg === 'mcp' && !command) command = true;
        else if (arg === '--dev' && !dev) dev = true;
        else if (arg === '--hub' && !hub) hub = true;
        else if (arg === '--profile' && profile === undefined && argv[index + 1] !== undefined) {
            profile = argv[index + 1];
            index += 1;
        } else if (arg.startsWith('--profile=') && profile === undefined) profile = arg.slice('--profile='.length);
        else return null;
    }
    if (!command || profile === '') return null;
    const stage: Stage = dev ? 'dev' : 'prod';
    return { profile: resolveProfile(profile, stage), stage, hub };
};
