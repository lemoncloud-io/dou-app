import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cacheMemory } from '@chatic/runtime-node';

import type { createBootNode } from './boot';

type Create = typeof createBootNode;

const bootOnce = async (
    profile: string,
    pick: (create: Create) => ReturnType<Create> = create => create()
): Promise<void> => {
    let done: Promise<void> | undefined;
    jest.isolateModules(() => {
        const { createBootNode: create } = jest.requireActual<{ createBootNode: Create }>('./boot');
        done = pick(create)({ profile, writeLine: () => undefined, env: {} }).then(booted => booted.stop());
    });
    await done;
};

describe('createBootNode db', () => {
    const directories: string[] = [];
    const profile = (): string => {
        const directory = mkdtempSync(join(tmpdir(), 'dou-boot-'));
        directories.push(directory);
        return directory;
    };

    afterEach(() => {
        for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
    });

    it('keeps the db in <profile>/node/dou.sqlite by default, one file per profile', async () => {
        const first = profile();
        const second = profile();

        await bootOnce(first);
        await bootOnce(second);

        for (const directory of [first, second]) {
            const file = join(directory, 'node', 'dou.sqlite');
            expect(existsSync(file)).toBe(true);
            expect(statSync(file).mode & 0o777).toBe(0o600);
        }
    });

    it('takes the db adapter it is handed, so a test can stay in memory', async () => {
        const directory = profile();

        await bootOnce(directory, create => create({ db: () => cacheMemory }));

        expect(existsSync(join(directory, 'node', 'dou.sqlite'))).toBe(false);
    });
});
