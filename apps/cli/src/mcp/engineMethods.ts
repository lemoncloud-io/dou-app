import { dirname } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';
import type { Place, Settings } from '@chatic/agent-tools';
import { pairNode } from '@chatic/host-node';
import type { PairingRequestState } from '@chatic/runtime/api';

import { nextSettings } from '../commands/rooms';
import { deviceNameFor } from '../deviceName';
import type { RoomsOptions } from '../commands/rooms';
import {
    connectClaude,
    defaultConnectEnv,
    desktopConfigPath,
    disconnectProfile,
    envAssignments,
    findRegistrations,
    grantClaudeCodePermissions,
    mcpCommandLine,
    registersHub,
    sameProfile,
    serverName,
} from '../connect/claude';
import type { ConnectEnv, Registration } from '../connect/claude';
import { codexRegistrations, codexState, connectCodex, disconnectCodex, readCodex } from '../connect/codex';
import { defaultServiceHost } from '../service/host';
import type { ServiceHost } from '../service/host';
import { programToRun } from '../service/launchd';
import { readRawSettings, sessionPlace, widens, writeSettingsFile } from '../settings/settingsFile';
import type { Stage } from '../stage/presets';
import type { RpcMethod } from './server';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const badParams = (message: string): AgentToolError => new AgentToolError('bad_params', message);

const roomsText = (params: Record<string, unknown>, key: string): string | undefined => {
    const value = params[key];
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || value.some(room => typeof room !== 'string')) {
        throw badParams(`${key} must be a list of room ids ("*" for every room)`);
    }
    return value.join(',');
};

const limitText = (params: Record<string, unknown>, key: string): string | undefined => {
    const value = params[key];
    if (value === undefined) return undefined;
    if (typeof value !== 'number') throw badParams(`${key} must be a number`);
    return String(value);
};

export const settingsChange = (input: unknown): RoomsOptions => {
    const params = isRecord(input) ? input : {};
    const options: RoomsOptions = {};
    if (params.tier !== undefined) {
        if (typeof params.tier !== 'string') throw badParams('tier must be a string');
        options.tier = params.tier;
    }
    const allow = roomsText(params, 'allowRooms');
    const write = roomsText(params, 'writeRooms');
    const push = roomsText(params, 'pushRooms');
    const perMinute = limitText(params, 'perMinute');
    const perHour = limitText(params, 'perHour');
    if (allow !== undefined) options.allow = allow;
    if (write !== undefined) options.write = write;
    if (push !== undefined) options.push = push;
    if (perMinute !== undefined) options.perMinute = perMinute;
    if (perHour !== undefined) options.perHour = perHour;
    return options;
};

export interface SettingsMethodOptions {
    profile: string;
    place?: () => Place;
}

export const settingsMethods = ({
    profile,
    place = sessionPlace,
}: SettingsMethodOptions): Record<string, RpcMethod> => ({
    'dou/settings/get': async () => ({ settings: readRawSettings(profile) }),
    'dou/settings/set': async input => {
        const options = settingsChange(input);
        const dryRun = isRecord(input) && input.dryRun === true;
        const before: Settings = readRawSettings(profile);
        let after: Settings;
        try {
            after = nextSettings(before, options, place());
        } catch (error) {
            throw badParams(error instanceof Error ? error.message : String(error));
        }
        if (!dryRun) writeSettingsFile(profile, after);
        return { before, after, widened: widens(before, after), saved: !dryRun };
    },
});

export type RegisterTarget = 'claude-code' | 'claude-desktop' | 'codex';

export interface RegisterMethodOptions {
    profile: string;
    stage: Stage;
    env?: ConnectEnv;
    host?: ServiceHost;
    program?: readonly string[];
    name?: string;
}

const targetOf = (input: unknown): RegisterTarget => {
    const target = isRecord(input) ? input.target : undefined;
    if (target !== 'claude-code' && target !== 'claude-desktop' && target !== 'codex') {
        throw badParams('target must be claude-code, claude-desktop or codex');
    }
    return target;
};

const programOf = (host: ServiceHost, given: readonly string[] | undefined): string[] => {
    try {
        return programToRun(given, host.execPath, host.argv1, host.platform);
    } catch (error) {
        throw new AgentToolError('register_failed', error instanceof Error ? error.message : String(error));
    }
};

const registrationState = (
    registrations: Registration[],
    where: RegisterTarget,
    name: string,
    profile: string,
    platform: NodeJS.Platform
) => {
    const here = registrations.filter(registration => registration.where === where);
    const mine = here.filter(
        registration => sameProfile(registration.profile, profile, platform) && !registration.legacy
    );
    if (mine.length > 0) return 'registered';
    return here.some(registration => registration.name === name) ? 'different' : 'not-registered';
};

const namesOf = (registrations: Registration[], profile: string, platform: NodeJS.Platform): string[] =>
    registrations
        .filter(registration => sameProfile(registration.profile, profile, platform))
        .map(registration => `${registration.where}:${registration.name}`);

export const registerMethods = ({
    profile,
    stage,
    env = defaultConnectEnv(),
    host = defaultServiceHost(),
    program: given,
    name = serverName(stage, profile, env.home, env.platform),
}: RegisterMethodOptions): Record<string, RpcMethod> => {
    const registered = (): string[] => programOf(host, given);
    return {
        'dou/register/list': async () => {
            const [codex, claudeVersion] = await Promise.all([readCodex(env), env.exec('claude', ['--version'])]);
            const registrations = [
                ...findRegistrations(env),
                ...(codex.installed && codex.servers ? codexRegistrations(codex.servers) : []),
            ];
            const claude = claudeVersion.code === 0;
            const desktopInstalled = env.exists(dirname(desktopConfigPath(env)));
            const line = mcpCommandLine(
                registered(),
                profile,
                stage,
                registersHub(stage, profile, env.home, env.platform)
            );
            return {
                name,
                profile,
                claudeCode: claude
                    ? registrationState(registrations, 'claude-code', name, profile, env.platform)
                    : 'not-installed',
                claudeDesktop: desktopInstalled
                    ? registrationState(registrations, 'claude-desktop', name, profile, env.platform)
                    : 'not-installed',
                codex: codexState(codex, name, profile, env.platform),
                registeredAs: namesOf(registrations, profile, env.platform),
                desktopConfig: desktopConfigPath(env),
                command: [...envAssignments(line.env), line.command, ...line.args].join(' '),
                argv: [line.command, ...line.args],
                ...(line.env ? { env: line.env } : {}),
            };
        },
        'dou/register/add': async input => {
            const target = targetOf(input);
            const replace = isRecord(input) && input.replace === true;
            const program = registered();
            const result =
                target === 'codex'
                    ? await connectCodex(env, { stage, profile, program, replace, name })
                    : await connectClaude(env, { stage, profile, program, replace, target, name });
            if ('failed' in result) throw new AgentToolError('register_failed', result.failed);
            if ('conflict' in result) return { conflict: result.conflict.map(row => row.profile) };
            const permissions =
                result.connected === 'claude-code' ? grantClaudeCodePermissions(env, result.name) : null;
            return {
                connected: result.connected,
                name: result.name,
                ...(permissions && 'failed' in permissions ? { permissionsFailed: permissions.failed } : {}),
            };
        },
        'dou/register/remove': async input => {
            const target = targetOf(input);
            if (target === 'codex') {
                const result = await disconnectCodex(env, profile);
                if ('failed' in result) throw new AgentToolError('register_failed', result.failed);
                return result;
            }
            return { removed: await disconnectProfile(env, profile, target) };
        },
    };
};

export type PairState =
    | { phase: 'idle' }
    | { phase: 'starting' }
    | { phase: 'waiting'; code: string; expiredAt: number; pairingId: string }
    | { phase: 'applying' }
    | { phase: 'done' }
    | { phase: 'failed'; message: string; reason?: 'no_server' };

const ENDED_MESSAGES: Record<string, string> = {
    denied: 'The phone denied the sign-in.',
    expired: 'The code expired. Start again for a new one.',
    lost: 'The pairing was lost. Start again.',
};

export const pairStateOf = (state: PairingRequestState): PairState => {
    switch (state.phase) {
        case 'requesting':
            return { phase: 'starting' };
        case 'waiting':
            return { phase: 'waiting', code: state.code, expiredAt: state.expiredAt, pairingId: state.pairingId };
        case 'applying':
            return { phase: 'applying' };
        case 'done':
            return { phase: 'done' };
        case 'failed':
            return {
                phase: 'failed',
                message: state.status ? `Pairing failed (status ${state.status}).` : 'Pairing failed.',
            };
        default:
            return { phase: 'failed', message: ENDED_MESSAGES[state.phase] ?? 'Pairing failed.' };
    }
};

export type Pair = typeof pairNode;

export interface PairOptions {
    unconfiguredReason?: string;
    agentDeviceName?: () => string;
}

const pairDeviceName = (params: unknown, options: PairOptions): string | undefined => {
    const client = (params as { client?: unknown } | null | undefined)?.client;
    if (client === undefined) return undefined;
    if (client !== 'agent') throw badParams('client must be "agent" or left out.');
    return (options.agentDeviceName ?? (() => deviceNameFor('agent')))();
};

export const pairMethods = (pair: Pair = pairNode, options: PairOptions = {}): Record<string, RpcMethod> => {
    let state: PairState = { phase: 'idle' };
    let controller: AbortController | null = null;
    return {
        'dou/pair/start': async params => {
            const deviceName = pairDeviceName(params, options);
            if (controller) throw new AgentToolError('busy', 'A pairing is already running.');
            if (options.unconfiguredReason) {
                state = { phase: 'failed', message: options.unconfiguredReason, reason: 'no_server' };
                return state;
            }
            const running = new AbortController();
            controller = running;
            state = { phase: 'starting' };
            pair({
                signal: running.signal,
                onChange: next => (state = pairStateOf(next)),
                ...(deviceName ? { deviceName } : {}),
            })
                .then(ended => (state = pairStateOf(ended)))
                .catch(error => {
                    state = running.signal.aborted
                        ? { phase: 'idle' }
                        : { phase: 'failed', message: error instanceof Error ? error.message : String(error) };
                })
                .finally(() => {
                    if (controller === running) controller = null;
                });
            return state;
        },
        'dou/pair/state': async () => state,
        'dou/pair/cancel': async () => {
            controller?.abort();
            controller = null;
            state = { phase: 'idle' };
            return state;
        },
    };
};
