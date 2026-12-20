import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, posix, win32 } from 'node:path';

export type ExecResult = { code: number; stdout: string; stderr: string };
export type Exec = (file: string, args: string[]) => Promise<ExecResult>;

export const withPath = (
    file: string,
    env: NodeJS.ProcessEnv = process.env,
    nodePath = process.execPath
): NodeJS.ProcessEnv => ({
    ...env,
    PATH: [dirname(file), dirname(nodePath), env.PATH].filter(Boolean).join(delimiter),
});

export interface ToolFiles {
    exists: (path: string) => boolean;
    read: (path: string) => string | null;
}

const toolFiles: ToolFiles = {
    exists: existsSync,
    read: path => {
        try {
            return readFileSync(path, 'utf8');
        } catch {
            return null;
        }
    },
};

const SHIM = /(?:"%_prog%"\s+(.*?)\s*)?"%dp0%\\([^"]+)"\s+%\*/i;

const pathEntries = (path: string): string[] =>
    path
        .split(win32.delimiter)
        .map(entry => entry.replace(/"/g, '').trim())
        .filter(Boolean);

export const launchOf = (
    file: string,
    platform: NodeJS.Platform = process.platform,
    files: ToolFiles = toolFiles,
    path = process.env.PATH ?? ''
): string[] | null => {
    if (platform !== 'win32' || !/\.cmd$/i.test(file)) return [file];
    const shim = SHIM.exec(files.read(file) ?? '');
    const target = shim?.[2];
    if (!shim || !target) return null;
    const dir = win32.dirname(file);
    const script = win32.join(dir, target);
    if (shim[0].indexOf('"%_prog%"') !== 0) return [script];
    const node = [dir, ...pathEntries(path)].map(folder => win32.join(folder, 'node.exe')).find(files.exists);
    const flags = (shim[1] ?? '').split(/\s+/).filter(Boolean);
    return node ? [node, ...flags, script] : null;
};

export const commandFor = (
    file: string,
    args: readonly string[],
    platform: NodeJS.Platform = process.platform,
    files: ToolFiles = toolFiles
): [string, string[]] | null => {
    const launch = launchOf(file, platform, files);
    const [command, ...prefix] = launch ?? [];
    return command ? [command, [...prefix, ...args]] : null;
};

export const execFileResult: Exec = (file, args) =>
    new Promise(resolve => {
        const command = commandFor(file, args);
        if (!command) {
            resolve({ code: 127, stdout: '', stderr: `${file} cannot be started` });
            return;
        }
        const options = { timeout: 15_000, env: withPath(file), windowsHide: true };
        execFile(command[0], command[1], options, (error, stdout, stderr) => {
            const code = error ? (typeof error.code === 'number' ? error.code : 127) : 0;
            resolve({ code, stdout: String(stdout), stderr: String(stderr) });
        });
    });

const runnable = (path: string): boolean => {
    try {
        accessSync(path, constants.X_OK);
        return launchOf(path) !== null;
    } catch {
        return false;
    }
};

export interface CandidateHost {
    path: string;
    home: string;
    platform: NodeJS.Platform;
    appData?: string | undefined;
}

const currentHost = (): CandidateHost => ({
    path: process.env.PATH ?? '',
    home: homedir(),
    platform: process.platform,
    appData: process.env['APPDATA'],
});

const installCandidates = (name: string, host: CandidateHost, extra: string[] = []): string[] => {
    if (host.platform === 'win32') {
        const npm = win32.join(host.appData || win32.join(host.home, 'AppData', 'Roaming'), 'npm');
        const dirs = [...pathEntries(host.path), win32.join(host.home, '.local', 'bin'), npm];
        return dirs.flatMap(dir => [win32.join(dir, `${name}.exe`), win32.join(dir, `${name}.cmd`)]);
    }
    return [
        ...host.path
            .split(posix.delimiter)
            .filter(Boolean)
            .map(dir => posix.join(dir, name)),
        posix.join(host.home, '.local', 'bin', name),
        ...extra,
        `/opt/homebrew/bin/${name}`,
        `/usr/local/bin/${name}`,
    ];
};

export const claudeCandidates = (host: CandidateHost = currentHost()): string[] =>
    installCandidates(
        'claude',
        host,
        host.platform === 'win32' ? [] : [posix.join(host.home, '.claude', 'local', 'claude')]
    );

export const findClaude = (candidates = claudeCandidates(), canRun = runnable): string | null =>
    candidates.find(canRun) ?? null;

export const codexCandidates = (host: CandidateHost = currentHost()): string[] => installCandidates('codex', host);

export const findCodex = (candidates = codexCandidates(), canRun = runnable): string | null =>
    candidates.find(canRun) ?? null;

export type Availability = { ok: true; path: string } | { ok: false; reason: 'not_installed' | 'signed_out' };

const signedOut = (statusJson: string): boolean => {
    try {
        const value: unknown = JSON.parse(statusJson);
        return typeof value === 'object' && value !== null && (value as Record<string, unknown>).loggedIn === false;
    } catch {
        return false;
    }
};

export const checkClaude = async (path: string | null, exec: Exec = execFileResult): Promise<Availability> => {
    if (!path) return { ok: false, reason: 'not_installed' };
    if ((await exec(path, ['--version'])).code !== 0) return { ok: false, reason: 'not_installed' };
    const status = await exec(path, ['auth', 'status', '--json']);
    return signedOut(status.stdout) ? { ok: false, reason: 'signed_out' } : { ok: true, path };
};
