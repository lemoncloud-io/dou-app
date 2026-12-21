import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cacheMemory, cacheSqlite, openSqliteDb } from '@chatic/runtime-node';
import type { SqliteDb } from '@chatic/runtime-node';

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

    it('closes the db when it stops, so booting twice in one process leaves no connection open', async () => {
        const directory = profile();
        const counts = { opened: 0, closed: 0 };
        const counting = (dir: string): SqliteDb => {
            const db = openSqliteDb(dir);
            counts.opened += 1;
            return {
                ports: db.ports,
                close: async () => {
                    await db.close();
                    counts.closed += 1;
                },
            };
        };
        const wal = join(directory, 'node', 'dou.sqlite-wal');

        await bootOnce(directory, create => create({ db: dir => cacheSqlite(dir, counting) }));
        expect(counts).toEqual({ opened: 1, closed: 1 });
        expect(existsSync(wal)).toBe(false);

        await bootOnce(directory, create => create({ db: dir => cacheSqlite(dir, counting) }));
        expect(counts).toEqual({ opened: 2, closed: 2 });
        expect(existsSync(wal)).toBe(false);
    });

    it('stops an engine on the memory db with nothing to close, as the Electron engine runs', async () => {
        expect('close' in cacheMemory).toBe(false);

        await expect(bootOnce(profile(), create => create({ db: () => cacheMemory }))).resolves.toBeUndefined();
    });
});
