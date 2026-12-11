import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { profileKey } from '../connect/claude';
import { shellLink } from '../mcp/shellLink';
import type { Stage } from '../stage/presets';
import { engineAlive } from './upstream';

export type StartedBy = 'running' | 'studio' | 'service' | 'spawned';

export interface EngineStarter {
    start(dir: string): Promise<StartedBy>;
}

export type Wake = (dir: string) => Promise<'woken' | 'stopped' | 'none'>;

export const SPAWN_GRACE_MS = 30_000;

export const engineArgs = (program: string[], dir: string, stage: Stage): string[] => {
    const envFile = join(dir, 'dou.env');
    return [
        ...program.slice(1),
        '--profile',
        dir,
        ...(stage === 'dev' ? ['--dev'] : []),
        ...(existsSync(envFile) ? ['--env-file', envFile] : []),
        '--log-file',
        join(dir, 'logs', 'node.log'),
        'serve',
    ];
};

export const studioShell = async (candidates: string[]): Promise<string | null> => {
    for (const dir of candidates) {
        if (!existsSync(join(dir, process.platform === 'win32' ? 'shell.pipe' : 'shell.sock'))) continue;
        try {
            await shellLink(dir, 2_000)('studio.get');
            return dir;
        } catch {
            continue;
        }
    }
    return null;
};

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export const waitForEngine = async (dir: string, waitMs: number): Promise<boolean> => {
    const deadline = Date.now() + waitMs;
    for (;;) {
        if (await engineAlive(dir)) return true;
        if (Date.now() >= deadline) return false;
        await pause(250);
    }
};

export type Spawn = (command: string, args: string[]) => Promise<void>;

const spawnDetached: Spawn = (command, args) =>
    new Promise((resolve, reject) => {
        const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
        child.once('error', reject);
        child.once('spawn', () => {
            child.unref();
            resolve();
        });
    });

export interface StarterOptions {
    program: () => string[];
    stage: Stage;
    studioCandidates: () => string[];
    stopped: (dir: string) => boolean;
    wake: Wake;
    spawnEngine?: Spawn;
    now?: () => number;
}

export const engineStarter = ({
    program,
    stage,
    studioCandidates,
    stopped,
    wake,
    spawnEngine = spawnDetached,
    now = Date.now,
}: StarterOptions): EngineStarter => {
    const spawned = new Map<string, number>();
    return {
        start: async dir => {
            if (await engineAlive(dir)) return 'running';
            if (stopped(dir)) {
                throw new AgentToolError(
                    'engine_stopped',
                    `DoU is stopped for ${dir}. Run: dou --profile ${dir} start`
                );
            }
            const woken = await wake(dir);
            if (woken === 'stopped') {
                throw new AgentToolError(
                    'engine_stopped',
                    `DoU is stopped for ${dir}. Run: dou --profile ${dir} start`
                );
            }
            if (woken === 'woken') return 'service';
            const studio = await studioShell(studioCandidates());
            if (studio) {
                await shellLink(studio)('profile_open', { dir });
                return 'studio';
            }
            const key = profileKey(dir);
            const last = spawned.get(key);
            if (last !== undefined && now() - last < SPAWN_GRACE_MS) return 'spawned';
            const [command = 'dou', ...rest] = program();
            try {
                await spawnEngine(command, engineArgs([command, ...rest], dir, stage));
            } catch (error) {
                throw new AgentToolError(
                    'engine_unavailable',
                    `Could not start the engine of ${dir}: ${error instanceof Error ? error.message : String(error)}`
                );
            }
            spawned.set(key, now());
            return 'spawned';
        },
    };
};
