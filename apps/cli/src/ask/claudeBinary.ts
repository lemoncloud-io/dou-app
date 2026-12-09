import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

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

export const execFileResult: Exec = (file, args) =>
    new Promise(resolve => {
        execFile(file, args, { timeout: 15_000, env: withPath(file) }, (error, stdout, stderr) => {
            const code = error ? (typeof error.code === 'number' ? error.code : 127) : 0;
            resolve({ code, stdout: String(stdout), stderr: String(stderr) });
        });
    });

const runnable = (path: string): boolean => {
    try {
        accessSync(path, constants.X_OK);
        return true;
    } catch {
        return false;
    }
};

export const claudeCandidates = (path = process.env.PATH ?? '', home = homedir()): string[] => [
    ...path
        .split(delimiter)
        .filter(Boolean)
        .map(dir => join(dir, 'claude')),
    join(home, '.local', 'bin', 'claude'),
    join(home, '.claude', 'local', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
];

export const findClaude = (candidates = claudeCandidates(), canRun = runnable): string | null =>
    candidates.find(canRun) ?? null;

export const codexCandidates = (path = process.env.PATH ?? '', home = homedir()): string[] => [
    ...path
        .split(delimiter)
        .filter(Boolean)
        .map(dir => join(dir, 'codex')),
    join(home, '.local', 'bin', 'codex'),
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
];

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
