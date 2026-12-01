import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import type { Stage } from '../stage/presets';

export interface Registration {
    where: 'claude-code' | 'claude-code-project' | 'claude-desktop';
    name: string;
    command: string;
    profile: string | null;
}

export interface ConnectEnv {
    home: string;
    platform: NodeJS.Platform;
    exists: (path: string) => boolean;
    read: (path: string) => string | null;
    exec: (file: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
}

export const defaultConnectEnv = (): ConnectEnv => ({
    home: homedir(),
    platform: process.platform,
    exists: existsSync,
    read: path => {
        try {
            return readFileSync(path, 'utf8');
        } catch {
            return null;
        }
    },
    exec: (file, args) =>
        new Promise(resolve => {
            execFile(file, args, (error, stdout, stderr) => {
                const code = error ? (typeof error.code === 'number' ? error.code : 127) : 0;
                resolve({ code, stdout: String(stdout), stderr: String(stderr) });
            });
        }),
});

export const serverName = (stage: Stage): string => (stage === 'prod' ? 'dou' : 'dou-dev');

export const desktopConfigPath = (env: ConnectEnv): string =>
    env.platform === 'darwin'
        ? join(env.home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : join(env.home, '.config', 'Claude', 'claude_desktop_config.json');

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const parseJson = (text: string | null): Record<string, unknown> => readObject(text) ?? {};

const readObject = (text: string | null): Record<string, unknown> | null => {
    if (!text) return {};
    try {
        const value: unknown = JSON.parse(text);
        return isRecord(value) ? value : null;
    } catch {
        return null;
    }
};

const profileOf = (args: unknown): string | null => {
    if (!Array.isArray(args)) return null;
    const at = args.indexOf('--profile');
    const value: unknown = at >= 0 ? args[at + 1] : undefined;
    return typeof value === 'string' ? value : null;
};

const douServers = (servers: unknown, where: Registration['where']): Registration[] =>
    isRecord(servers)
        ? Object.entries(servers).flatMap(([name, server]) => {
              if (!isRecord(server) || typeof server.command !== 'string') return [];
              if (basename(server.command).replace(/\.exe$/, '') !== 'dou-mcp') return [];
              return [{ where, name, command: server.command, profile: profileOf(server.args) }];
          })
        : [];

export const findRegistrations = (env: ConnectEnv): Registration[] => {
    const code = parseJson(env.read(join(env.home, '.claude.json')));
    const projects = isRecord(code.projects) ? Object.values(code.projects) : [];
    const desktop = parseJson(env.read(desktopConfigPath(env)));
    return [
        ...douServers(code.mcpServers, 'claude-code'),
        ...projects.flatMap(project =>
            isRecord(project) ? douServers(project.mcpServers, 'claude-code-project') : []
        ),
        ...douServers(desktop.mcpServers, 'claude-desktop'),
    ];
};

const realOr = (path: string): string => {
    try {
        return realpathSync(path);
    } catch {
        return path;
    }
};

const brewBin = (path: string): string | null => {
    const at = path.indexOf('/Cellar/');
    return at >= 0 ? join(path.slice(0, at), 'bin') : null;
};

export const findDouMcp = (execPath: string, script: string | undefined, env: ConnectEnv): string | null => {
    const name = env.platform === 'win32' ? 'dou-mcp.exe' : 'dou-mcp';
    const folders = [dirname(execPath), dirname(realOr(execPath)), ...(script ? [dirname(script)] : [])];
    const stable = brewBin(realOr(execPath));
    const candidates = [...(stable ? [stable] : []), ...folders].map(folder => join(folder, name));
    return candidates.find(env.exists) ?? null;
};

export type ConnectResult =
    | { connected: 'claude-code' | 'claude-desktop'; name: string }
    | { conflict: Registration[] }
    | { failed: string };

export interface ConnectRequest {
    stage: Stage;
    profile: string;
    douMcp: string;
    replace: boolean;
}

const writeDesktopConfig = (env: ConnectEnv, change: (servers: Record<string, unknown>) => void): string | null => {
    const path = desktopConfigPath(env);
    if (!env.exists(dirname(path))) return 'Claude Desktop is not installed, and the claude command was not found.';
    const config = readObject(env.read(path));
    if (!config) return `${path} is not a JSON object; fix or remove it, then try again.`;
    const backup = `${path}.dou-backup`;
    if (env.exists(path) && !env.exists(backup)) copyFileSync(path, backup);
    const servers = isRecord(config.mcpServers) ? { ...config.mcpServers } : {};
    change(servers);
    config.mcpServers = servers;
    const staged = `${path}.tmp`;
    writeFileSync(staged, `${JSON.stringify(config, null, 2)}\n`);
    renameSync(staged, path);
    return null;
};

const hasClaude = async (env: ConnectEnv): Promise<boolean> => (await env.exec('claude', ['--version'])).code === 0;

export const connectClaude = async (env: ConnectEnv, request: ConnectRequest): Promise<ConnectResult> => {
    const name = serverName(request.stage);
    const code = await hasClaude(env);
    const target: Registration['where'] = code ? 'claude-code' : 'claude-desktop';
    const sameName = findRegistrations(env).filter(
        registration => registration.where === target && registration.name === name
    );
    const clashes = sameName.filter(registration => registration.profile !== request.profile);
    if (clashes.length > 0 && !request.replace) return { conflict: clashes };
    if (!code) {
        const failed = writeDesktopConfig(env, servers => {
            servers[name] = { command: request.douMcp, args: ['--profile', request.profile] };
        });
        return failed ? { failed } : { connected: 'claude-desktop', name };
    }
    if (sameName.length > 0) await env.exec('claude', ['mcp', 'remove', '--scope', 'user', name]);
    const added = await env.exec('claude', [
        'mcp',
        'add',
        '--scope',
        'user',
        name,
        '--',
        request.douMcp,
        '--profile',
        request.profile,
    ]);
    return added.code === 0
        ? { connected: 'claude-code', name }
        : { failed: added.stderr.trim() || 'claude mcp add failed' };
};

export const disconnectProfile = async (env: ConnectEnv, profile: string): Promise<string[]> => {
    const mine = findRegistrations(env).filter(registration => registration.profile === profile);
    const removed: string[] = [];
    for (const registration of mine) {
        if (registration.where === 'claude-desktop') {
            const failed = writeDesktopConfig(env, servers => {
                delete servers[registration.name];
            });
            if (!failed) removed.push(`claude-desktop:${registration.name}`);
        } else if (registration.where === 'claude-code') {
            const result = await env.exec('claude', ['mcp', 'remove', '--scope', 'user', registration.name]);
            if (result.code === 0) removed.push(`claude-code:${registration.name}`);
        }
    }
    return removed;
};

export const TRANSLOCATED = '/AppTranslocation/';
