import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { engineArgs, engineStarter, SPAWN_GRACE_MS, stageOfFolder } from './engineStart';
import type { StarterOptions } from './engineStart';

describe('engineStarter', () => {
    let dir: string;
    let spawned: string[][];
    let clock: number;

    const starter = (overrides: Partial<StarterOptions> = {}) =>
        engineStarter({
            program: () => ['/usr/local/bin/dou'],
            stage: 'prod',
            studioCandidates: () => [],
            stopped: () => false,
            wake: async () => 'none',
            spawnEngine: async (command, args) => {
                spawned.push([command, ...args]);
            },
            now: () => clock,
            ...overrides,
        });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-starter-'));
        spawned = [];
        clock = 1_000;
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('keeps a profile stopped by dou stop stopped', async () => {
        await expect(starter({ stopped: () => true }).start(dir)).rejects.toMatchObject({ code: 'engine_stopped' });
        await expect(starter({ wake: async () => 'stopped' }).start(dir)).rejects.toMatchObject({
            code: 'engine_stopped',
        });
        expect(spawned).toEqual([]);
    });

    it('lets the background service start the profile it serves instead of spawning one', async () => {
        expect(await starter({ wake: async () => 'woken' }).start(dir)).toBe('service');
        expect(spawned).toEqual([]);
    });

    it('spawns one engine per profile while it boots', async () => {
        const once = starter();
        expect(await once.start(dir)).toBe('spawned');
        expect(await once.start(dir)).toBe('spawned');
        expect(spawned).toEqual([['/usr/local/bin/dou', ...engineArgs(['/usr/local/bin/dou'], dir, 'prod')]]);
        clock += SPAWN_GRACE_MS;
        await once.start(dir);
        expect(spawned).toHaveLength(2);
    });

    it('turns push off for an engine of the other stage', async () => {
        const envs: Array<Record<string, string> | undefined> = [];
        const recording = starter({
            spawnEngine: async (_command, _args, env) => {
                envs.push(env);
            },
        });
        const other = join(dir, 'dev-2');
        mkdirSync(other);
        await recording.start(dir);
        await recording.start(other);
        expect(envs).toEqual([{}, { DOU_PUSH: 'off' }]);
    });

    it('reports a program that cannot be spawned as an unavailable engine', async () => {
        const failing = starter({
            spawnEngine: async () => {
                throw new Error('spawn ENOENT');
            },
        });
        await expect(failing.start(dir)).rejects.toMatchObject({ code: 'engine_unavailable' });
    });

    it('starts a folder on the stage its stage file names, then its folder name, else on its own stage', () => {
        expect(stageOfFolder(dir, 'prod')).toBe('prod');
        const named = join(dir, 'dev-3');
        mkdirSync(named);
        expect(stageOfFolder(named, 'prod')).toBe('dev');
        expect(stageOfFolder(join(dir, 'prod'), 'dev')).toBe('prod');
        writeFileSync(join(dir, 'stage'), 'dev\n');
        expect(stageOfFolder(dir, 'prod')).toBe('dev');
        writeFileSync(join(dir, 'stage'), 'staging\n');
        expect(stageOfFolder(dir, 'prod')).toBe('prod');
    });

    it('builds the serve command for the profile, with --dev on the dev stage', () => {
        expect(engineArgs(['node', 'main.mjs'], dir, 'dev')).toEqual([
            'main.mjs',
            '--profile',
            dir,
            '--dev',
            '--log-file',
            join(dir, 'logs', 'node.log'),
            'serve',
        ]);
    });
});
