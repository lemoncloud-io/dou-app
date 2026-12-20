import type { Stage } from '../stage/presets';

import {
    conflicts,
    douServers,
    EXIT_NOT_FOUND,
    EXIT_TIMED_OUT,
    envFlags,
    mcpCommandLine,
    registersHub,
    sameProfile,
    serverName,
} from './claude';
import type { ConnectEnv, ConnectResult, Registration } from './claude';

export interface CodexServer {
    name: string;
    command: string;
    args: string[];
}

export type CodexList = { installed: false } | { installed: true; servers: CodexServer[] | null };

export type CodexState = 'registered' | 'not-registered' | 'different' | 'not-installed' | 'unreadable';

export interface CodexConnectRequest {
    stage: Stage;
    profile: string;
    program: string[];
    replace: boolean;
    name?: string;
}

export const CODEX_TIMEOUT_MS = 15_000;
const CODEX_MISSING = 'The codex command was not found.';
const LIST_FAILED = 'codex mcp list --json failed, so DoU could not check what Codex already has.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const parseCodexList = (stdout: string): CodexServer[] | null => {
    let value: unknown;
    try {
        value = JSON.parse(stdout);
    } catch {
        return null;
    }
    if (!Array.isArray(value)) return null;
    const servers: CodexServer[] = [];
    for (const entry of value) {
        if (!isRecord(entry) || typeof entry.name !== 'string' || !isRecord(entry.transport)) return null;
        const { type, command, args } = entry.transport;
        if (typeof command !== 'string') {
            if (typeof type === 'string' && type !== 'stdio') continue;
            return null;
        }
        if (args !== undefined && args !== null && !Array.isArray(args)) return null;
        servers.push({ name: entry.name, command, args: (args ?? []).filter(arg => typeof arg === 'string') });
    }
    return servers;
};

const run = (env: ConnectEnv, args: string[]) => env.exec('codex', args, { timeoutMs: CODEX_TIMEOUT_MS });

const failureOf = (verb: string, result: { code: number; stderr: string }): string =>
    result.code === EXIT_TIMED_OUT
        ? `codex mcp ${verb} timed out after ${CODEX_TIMEOUT_MS / 1000} s.`
        : result.stderr.trim() || `codex mcp ${verb} failed (exit ${result.code}).`;

export const readCodex = async (env: ConnectEnv): Promise<CodexList> => {
    const result = await run(env, ['mcp', 'list', '--json']);
    if (result.code === EXIT_NOT_FOUND) return { installed: false };
    return { installed: true, servers: result.code === 0 ? parseCodexList(result.stdout) : null };
};

export const codexRegistrations = (servers: CodexServer[]): Registration[] =>
    douServers(Object.fromEntries(servers.map(({ name, command, args }) => [name, { command, args }])), 'codex');

export const codexState = (list: CodexList, name: string, profile: string, platform: NodeJS.Platform): CodexState => {
    if (!list.installed) return 'not-installed';
    if (!list.servers) return 'unreadable';
    const registrations = codexRegistrations(list.servers);
    if (
        registrations.some(registration => sameProfile(registration.profile, profile, platform) && !registration.legacy)
    ) {
        return 'registered';
    }
    return registrations.some(registration => registration.name === name) ? 'different' : 'not-registered';
};

export const connectCodex = async (env: ConnectEnv, request: CodexConnectRequest): Promise<ConnectResult> => {
    const name = request.name ?? serverName(request.stage, request.profile, env.home, env.platform);
    const list = await readCodex(env);
    if (!list.installed) return { failed: CODEX_MISSING };
    if (!list.servers) return { failed: LIST_FAILED };
    const registrations = codexRegistrations(list.servers);
    const ours = registrations.some(registration => registration.name === name);
    if (!ours && list.servers.some(server => server.name === name)) {
        return { failed: `Codex already has a server named ${name} that is not DoU; remove it first.` };
    }
    const clashes = conflicts(registrations, 'codex', name, request.profile, env.platform);
    if (clashes.length > 0 && !request.replace) return { conflict: clashes };
    const line = mcpCommandLine(
        request.program,
        request.profile,
        request.stage,
        registersHub(request.stage, request.profile, env.home, env.platform)
    );
    if (ours) {
        const removed = await run(env, ['mcp', 'remove', name]);
        if (removed.code !== 0) return { failed: failureOf('remove', removed) };
    }
    const added = await run(env, [
        'mcp',
        'add',
        name,
        ...envFlags('--env', line.env),
        '--',
        line.command,
        ...line.args,
    ]);
    if (added.code === 0) return { connected: 'codex', name };
    const failed = failureOf('add', added);
    if (!ours) return { failed };
    return { failed: `${failed.replace(/\.?$/, '.')} The earlier ${name} entry was already removed; connect again.` };
};

export const disconnectCodex = async (
    env: ConnectEnv,
    profile: string
): Promise<{ removed: string[] } | { failed: string }> => {
    const list = await readCodex(env);
    if (!list.installed) return { failed: CODEX_MISSING };
    if (!list.servers) return { failed: LIST_FAILED };
    const removed: string[] = [];
    const kept: string[] = [];
    for (const registration of codexRegistrations(list.servers)) {
        if (!sameProfile(registration.profile, profile, env.platform)) continue;
        const result = await run(env, ['mcp', 'remove', registration.name]);
        if (result.code === 0) removed.push(`codex:${registration.name}`);
        else kept.push(`${registration.name}: ${failureOf('remove', result)}`);
    }
    return kept.length > 0 ? { failed: `Codex kept ${kept.join('; ')}` } : { removed };
};
