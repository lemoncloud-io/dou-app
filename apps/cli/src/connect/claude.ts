import { execFile, type ExecFileException } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, win32 } from 'node:path';

import { POST_TOOL_NAMES, READ_TOOL_NAMES } from '@chatic/agent-tools';

import { commandFor, findClaude, findCodex, withPath } from '../ask/claudeBinary';
import { HUB_ASK_TOOLS, HUB_READ_TOOLS } from '../hub/names';
import { CLOUD_GRANT_ASK_TOOLS, CLOUD_GRANT_READ_TOOLS } from '../mcp/cloudGrantTools';
import { DEPLOY_ASK_TOOLS, DEPLOY_READ_TOOLS } from '../mcp/deployTools';
import { HARNESS_ASK_TOOLS, HARNESS_READ_TOOLS } from '../mcp/harnessTools';
import { SETTINGS_UPDATE } from '../mcp/settingsTools';
import type { Stage } from '../stage/presets';

export interface Registration {
    where: 'claude-code' | 'claude-code-project' | 'claude-desktop' | 'codex';
    name: string;
    command: string;
    profile: string | null;
    legacy: boolean;
}

export interface ConnectEnv {
    home: string;
    platform: NodeJS.Platform;
    appData?: string | undefined;
    localAppData?: string | undefined;
    exists: (path: string) => boolean;
    read: (path: string) => string | null;
    exec: (
        file: string,
        args: string[],
        options?: ExecOptions
    ) => Promise<{ code: number; stdout: string; stderr: string }>;
}

export interface ExecOptions {
    timeoutMs?: number;
}

const FINDERS: Record<string, () => string | null> = { claude: () => findClaude(), codex: () => findCodex() };

export const EXIT_TIMED_OUT = 124;
export const EXIT_NOT_FOUND = 127;
const EXIT_SPAWN_FAILED = 126;

const exitCodeOf = (error: ExecFileException | null): number => {
    if (!error) return 0;
    if (typeof error.code === 'number') return error.code;
    if (error.code === 'ENOENT') return EXIT_NOT_FOUND;
    return error.killed && error.signal === 'SIGTERM' ? EXIT_TIMED_OUT : EXIT_SPAWN_FAILED;
};

const killTree = (pid: number | undefined): void => {
    if (pid) execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => undefined);
};

export const programFor = (file: string, find: (() => string | null) | undefined = FINDERS[file]): string =>
    Object.hasOwn(FINDERS, file) && find ? (find() ?? file) : file;

export const defaultConnectEnv = (): ConnectEnv => ({
    home: homedir(),
    platform: process.platform,
    appData: process.env['APPDATA'],
    localAppData: process.env['LOCALAPPDATA'],
    exists: existsSync,
    read: path => {
        try {
            return readFileSync(path, 'utf8');
        } catch {
            return null;
        }
    },
    exec: (file, args, { timeoutMs } = {}) =>
        new Promise(resolve => {
            const program = programFor(file);
            const command = commandFor(program, args);
            if (!command) {
                resolve({ code: EXIT_NOT_FOUND, stdout: '', stderr: `${program} cannot be started` });
                return;
            }
            const killsTree = process.platform === 'win32' && timeoutMs !== undefined;
            const options = {
                windowsHide: true,
                ...(timeoutMs && !killsTree ? { timeout: timeoutMs } : {}),
                ...(program === file ? {} : { env: withPath(program) }),
            };
            let timer: ReturnType<typeof setTimeout> | undefined;
            let timedOut = false;
            const child = execFile(command[0], command[1], options, (error, stdout, stderr) => {
                clearTimeout(timer);
                const code = timedOut ? EXIT_TIMED_OUT : exitCodeOf(error);
                resolve({ code, stdout: String(stdout), stderr: String(stderr) });
            });
            if (killsTree) {
                timer = setTimeout(() => {
                    timedOut = true;
                    killTree(child.pid);
                }, timeoutMs);
            }
        }),
});

const FOLDER_NAME_LENGTH = 32;

const VERBATIM_PREFIX = '\\\\?\\';

const realPath = (path: string): string => {
    try {
        return realpathSync.native(path);
    } catch {
        return path;
    }
};

const pathsFor = (platform: NodeJS.Platform) => (platform === 'win32' ? win32 : posix);

export const profileKey = (path: string, platform: NodeJS.Platform = process.platform): string => {
    const plain = path.startsWith(VERBATIM_PREFIX) ? path.slice(VERBATIM_PREFIX.length) : path;
    const full = pathsFor(platform).resolve(plain);
    const real = platform === process.platform ? realPath(full) : full;
    return platform === 'win32' ? real.toLowerCase() : real;
};

const folderPart = (profile: string, platform: NodeJS.Platform): string =>
    pathsFor(platform)
        .basename(profileKey(profile, platform))
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .slice(0, FOLDER_NAME_LENGTH)
        .replace(/^-+|-+$/g, '');

const isDefaultProfile = (stage: Stage, profile: string, home: string, platform: NodeJS.Platform): boolean =>
    profileKey(profile, platform) === profileKey(pathsFor(platform).join(home, '.dou', stage), platform);

export const serverName = (
    stage: Stage,
    profile: string,
    home: string,
    platform: NodeJS.Platform = process.platform
): string => {
    if (isDefaultProfile(stage, profile, home, platform)) return stage === 'prod' ? 'dou' : 'dou-dev';
    return `dou-${folderPart(profile, platform) || 'profile'}`;
};

export const sameProfile = (
    registered: string | null,
    profile: string,
    platform: NodeJS.Platform = process.platform
): boolean => registered !== null && profileKey(registered, platform) === profileKey(profile, platform);

export const conflicts = (
    registrations: Registration[],
    where: Registration['where'],
    name: string,
    profile: string,
    platform: NodeJS.Platform = process.platform
): Registration[] =>
    registrations.filter(
        registration =>
            registration.where === where &&
            registration.name === name &&
            !sameProfile(registration.profile, profile, platform)
    );

const DESKTOP_STORE_PACKAGE = 'Claude_pzs8sxrjxfjjc';
const DESKTOP_CONFIG = 'claude_desktop_config.json';

const desktopConfigDir = (env: ConnectEnv): string => {
    if (env.platform === 'darwin') return posix.join(env.home, 'Library', 'Application Support', 'Claude');
    if (env.platform !== 'win32') return posix.join(env.home, '.config', 'Claude');
    const local = env.localAppData || win32.join(env.home, 'AppData', 'Local');
    const store = win32.join(local, 'Packages', DESKTOP_STORE_PACKAGE, 'LocalCache', 'Roaming', 'Claude');
    const roaming = win32.join(env.appData || win32.join(env.home, 'AppData', 'Roaming'), 'Claude');
    const holding = [store, roaming].find(dir => env.exists(win32.join(dir, DESKTOP_CONFIG)));
    return holding ?? (env.exists(store) ? store : roaming);
};

export const desktopConfigPath = (env: ConnectEnv): string =>
    pathsFor(env.platform).join(desktopConfigDir(env), DESKTOP_CONFIG);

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

const executableName = (command: string): string => basename(command).replace(/\.exe$/, '');

const isDouPipe = (command: string, args: unknown): boolean => {
    if (!Array.isArray(args) || !args.includes('mcp') || !args.includes('--profile')) return false;
    const name = executableName(command);
    return name === 'dou' || name.startsWith('dou-') || args.some(arg => String(arg).endsWith('main.mjs'));
};

export const douServers = (servers: unknown, where: Registration['where']): Registration[] =>
    isRecord(servers)
        ? Object.entries(servers).flatMap(([name, server]) => {
              if (!isRecord(server) || typeof server.command !== 'string') return [];
              const legacy = executableName(server.command) === 'dou-mcp';
              if (!legacy && !isDouPipe(server.command, server.args)) return [];
              return [{ where, name, command: server.command, profile: profileOf(server.args), legacy }];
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

export interface McpCommandLine {
    command: string;
    args: string[];
    env?: Record<string, string>;
}

const ENV_ASSIGNMENT = /^[A-Z_][A-Z0-9_]*=/;

export const mcpCommandLine = (program: string[], profile: string, stage: Stage, hub = false): McpCommandLine => {
    const commandAt = program.findIndex(part => !ENV_ASSIGNMENT.test(part));
    const assignments = program.slice(0, commandAt < 0 ? program.length : commandAt);
    const [command = 'dou', ...rest] = program.slice(assignments.length);
    const env = Object.fromEntries(
        assignments.map(part => [part.slice(0, part.indexOf('=')), part.slice(part.indexOf('=') + 1)])
    );
    return {
        command,
        args: [...rest, 'mcp', ...(hub ? ['--hub'] : []), '--profile', profile, ...(stage === 'dev' ? ['--dev'] : [])],
        ...(assignments.length > 0 ? { env } : {}),
    };
};

export const envAssignments = (env: Record<string, string> | undefined): string[] =>
    Object.entries(env ?? {}).map(([key, value]) => `${key}=${value}`);

export const envFlags = (flag: string, env: Record<string, string> | undefined): string[] =>
    envAssignments(env).flatMap(assignment => [flag, assignment]);

export const registersHub = (stage: Stage, profile: string, home: string, platform: NodeJS.Platform): boolean =>
    isDefaultProfile(stage, profile, home, platform);

export type ConnectResult =
    | { connected: 'claude-code' | 'claude-desktop' | 'codex'; name: string }
    | { conflict: Registration[] }
    | { failed: string };

export interface ConnectRequest {
    stage: Stage;
    profile: string;
    program: string[];
    replace: boolean;
    target?: 'claude-code' | 'claude-desktop';
    name?: string;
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

export const claudeSettingsPath = (env: ConnectEnv): string => join(env.home, '.claude', 'settings.json');

export interface PermissionRules {
    allow: string[];
    posts: string[];
    ask: string[];
}

export const permissionRules = (name: string): PermissionRules => ({
    allow: [
        ...READ_TOOL_NAMES,
        ...HARNESS_READ_TOOLS,
        ...HUB_READ_TOOLS,
        ...DEPLOY_READ_TOOLS,
        ...CLOUD_GRANT_READ_TOOLS,
    ].map(tool => `mcp__${name}__${tool}`),
    posts: POST_TOOL_NAMES.map(tool => `mcp__${name}__${tool}`),
    ask: [SETTINGS_UPDATE, ...HUB_ASK_TOOLS, ...HARNESS_ASK_TOOLS, ...DEPLOY_ASK_TOOLS, ...CLOUD_GRANT_ASK_TOOLS].map(
        tool => `mcp__${name}__${tool}`
    ),
});

const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export const grantClaudeCodePermissions = (env: ConnectEnv, name: string): { added: string[] } | { failed: string } => {
    const path = claudeSettingsPath(env);
    const config = readObject(env.read(path));
    if (!config) return { failed: `${path} is not a JSON object; DoU's permission rules were not added.` };
    const rules = permissionRules(name);
    const permissions = isRecord(config.permissions) ? { ...config.permissions } : {};
    const allow = strings(permissions.allow).filter(rule => !rules.ask.includes(rule));
    const ask = strings(permissions.ask).filter(rule => !rules.posts.includes(rule));
    const added = [
        ...rules.allow.filter(rule => !allow.includes(rule)),
        ...rules.ask.filter(rule => !ask.includes(rule)),
    ];
    permissions.allow = [...allow, ...rules.allow.filter(rule => !allow.includes(rule))];
    permissions.ask = [...ask, ...rules.ask.filter(rule => !ask.includes(rule))];
    config.permissions = permissions;
    mkdirSync(dirname(path), { recursive: true });
    const backup = `${path}.dou-backup`;
    if (env.exists(path) && !env.exists(backup)) copyFileSync(path, backup);
    const staged = `${path}.tmp`;
    writeFileSync(staged, `${JSON.stringify(config, null, 2)}\n`);
    renameSync(staged, path);
    return { added };
};

export const connectClaude = async (env: ConnectEnv, request: ConnectRequest): Promise<ConnectResult> => {
    const name = request.name ?? serverName(request.stage, request.profile, env.home, env.platform);
    const found = request.target === 'claude-desktop' ? false : await hasClaude(env);
    if (request.target === 'claude-code' && !found) return { failed: 'The claude command was not found.' };
    const code = found;
    const target: Registration['where'] = code ? 'claude-code' : 'claude-desktop';
    const registrations = findRegistrations(env);
    const sameName = registrations.filter(registration => registration.where === target && registration.name === name);
    const clashes = conflicts(registrations, target, name, request.profile, env.platform);
    if (clashes.length > 0 && !request.replace) return { conflict: clashes };
    const line = mcpCommandLine(
        request.program,
        request.profile,
        request.stage,
        registersHub(request.stage, request.profile, env.home, env.platform)
    );
    if (!code) {
        const failed = writeDesktopConfig(env, servers => {
            servers[name] = { command: line.command, args: line.args, ...(line.env ? { env: line.env } : {}) };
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
        ...envFlags('-e', line.env),
        '--',
        line.command,
        ...line.args,
    ]);
    return added.code === 0
        ? { connected: 'claude-code', name }
        : { failed: added.stderr.trim() || 'claude mcp add failed' };
};

export const disconnectProfile = async (
    env: ConnectEnv,
    profile: string,
    where?: Registration['where']
): Promise<string[]> => {
    const mine = findRegistrations(env).filter(
        registration =>
            sameProfile(registration.profile, profile, env.platform) &&
            (where === undefined || registration.where === where)
    );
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
