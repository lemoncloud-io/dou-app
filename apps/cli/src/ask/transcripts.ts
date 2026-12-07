import { existsSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const MAX_KEY = 200;

export const claudeConfigDir = (env: NodeJS.ProcessEnv = process.env): string =>
    env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), '.claude');

export const projectKey = (folder: string): string => folder.replace(/[^a-zA-Z0-9]/g, '-');

const realOr = (folder: string): string => {
    try {
        return realpathSync(folder);
    } catch {
        return folder;
    }
};

const matches = (name: string, key: string): boolean =>
    name === key || (key.length > MAX_KEY && name.startsWith(`${key.slice(0, MAX_KEY)}-`));

export const transcriptDirs = (workDir: string, env: NodeJS.ProcessEnv = process.env): string[] => {
    const root = join(claudeConfigDir(env), 'projects');
    if (!existsSync(root)) return [];
    const keys = [...new Set([projectKey(realOr(workDir)), projectKey(workDir)])];
    return readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && keys.some(key => matches(entry.name, key)))
        .map(entry => join(root, entry.name));
};

const sessionFiles = (dir: string): string[] => {
    try {
        return readdirSync(dir).filter(name => name.endsWith('.jsonl'));
    } catch {
        return [];
    }
};

export const countTranscripts = (workDir: string, env?: NodeJS.ProcessEnv): number =>
    transcriptDirs(workDir, env).reduce((total, dir) => total + sessionFiles(dir).length, 0);

export const removeTranscripts = (workDir: string, env?: NodeJS.ProcessEnv): number => {
    let removed = 0;
    for (const dir of transcriptDirs(workDir, env)) {
        removed += sessionFiles(dir).length;
        rmSync(dir, { recursive: true, force: true });
    }
    return removed;
};

export const removeTranscript = (workDir: string, sessionId: string, env?: NodeJS.ProcessEnv): void => {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return;
    for (const dir of transcriptDirs(workDir, env)) {
        rmSync(join(dir, `${sessionId}.jsonl`), { force: true });
        rmSync(join(dir, sessionId), { recursive: true, force: true });
    }
};
