import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DataContextProvider } from '@chatic/data-model';
import { NATIVE_CACHE_ROUTE } from '@chatic/db-bridge';
import { MEMORY_DB_ROUTE } from '@chatic/db-memory';
import type { Logger } from '@chatic/logger';

import { cacheSqlite } from './adapters';
import { openSqliteDatabase } from '@chatic/db-sqlite-node';
import type { ISqliteDatabase } from '@chatic/db-sqlite';

import {
    SQLITE_DB_LATE_CALL_TAG,
    SQLITE_DB_UNAVAILABLE_TAG,
    openSqliteDb,
    sqliteDbFile,
    sqliteDbPorts,
} from './sqliteDb';

const quietLogger = () =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as Logger & {
        warn: jest.Mock;
        error: jest.Mock;
        debug: jest.Mock;
    };

const countingOpen = () => {
    const counts = { opened: 0, closed: 0 };
    const open = (logger: Logger, path: string): ISqliteDatabase => {
        const database = openSqliteDatabase(logger, path);
        counts.opened += 1;
        const close = database.close.bind(database);
        database.close = () => {
            counts.closed += 1;
            close();
        };
        return database;
    };
    return { counts, open };
};

const scope = (cid: string, uid: string) => ({ getContext: () => ({ cid, uid }) }) as unknown as DataContextProvider;

describe('sqliteDbPorts', () => {
    let directory: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'runtime-node-sqlite-'));
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    it('keeps rows in <directory>/dou.sqlite, so a new engine on the same folder reads them', async () => {
        const logger = quietLogger();
        const first = sqliteDbPorts(directory, { logger });
        expect(first.route('user')).toBe(NATIVE_CACHE_ROUTE);
        await first
            .storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u1'), undefined)
            .save('u9', { id: 'u9', name: 'n' } as never);

        expect(sqliteDbFile(directory)).toBe(join(directory, 'dou.sqlite'));
        expect(statSync(sqliteDbFile(directory)).mode & 0o777).toBe(0o600);

        const second = sqliteDbPorts(directory, { logger });
        await expect(
            second.storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u1'), undefined).load('u9')
        ).resolves.toMatchObject({
            id: 'u9',
            name: 'n',
        });
        await expect(
            second.storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u2'), undefined).load('u9')
        ).resolves.toBeFalsy();
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('falls back to memory when the file cannot be opened, logging the path and the code only', () => {
        const logger = quietLogger();
        const blocked = join(directory, 'not-a-folder');
        writeFileSync(blocked, 'x');

        const ports = sqliteDbPorts(blocked, { logger });

        expect(ports.route('user')).toBe(MEMORY_DB_ROUTE);
        expect(logger.warn).toHaveBeenCalledWith(SQLITE_DB_UNAVAILABLE_TAG, expect.any(String), {
            data: { path: join(blocked, 'dou.sqlite'), code: expect.any(String) },
        });
    });

    it('falls back to memory when the driver itself is missing', () => {
        const logger = quietLogger();
        const open = () => {
            throw Object.assign(new Error('no node:sqlite'), { code: 'ERR_NODE_SQLITE_UNAVAILABLE' });
        };

        expect(sqliteDbPorts(directory, { logger, open }).route('chat')).toBe(MEMORY_DB_ROUTE);
        expect(logger.warn.mock.calls[0][2]).toEqual({
            data: { path: join(directory, 'dou.sqlite'), code: 'ERR_NODE_SQLITE_UNAVAILABLE' },
        });
        expect(existsSync(join(directory, 'dou.sqlite'))).toBe(false);
    });
});

describe('openSqliteDb close', () => {
    let directory: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'runtime-node-sqlite-close-'));
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    it('closes the connection after the queued calls, so the WAL is checkpointed and removed', async () => {
        const logger = quietLogger();
        const { counts, open } = countingOpen();
        const db = openSqliteDb(directory, { logger, open });
        const users = db.ports.storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u1'), undefined);
        await users.save('u1', { id: 'u1', name: 'a' } as never);
        expect(existsSync(`${sqliteDbFile(directory)}-wal`)).toBe(true);

        const queued = users.save('u2', { id: 'u2', name: 'b' } as never);
        await db.close();
        await queued;

        expect(counts).toEqual({ opened: 1, closed: 1 });
        expect(existsSync(`${sqliteDbFile(directory)}-wal`)).toBe(false);
        await db.close();
        expect(counts.closed).toBe(1);

        const again = openSqliteDb(directory, { logger });
        await expect(
            again.ports.storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u1'), undefined).load('u2')
        ).resolves.toMatchObject({ id: 'u2', name: 'b' });
        await again.close();
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('answers a call that arrives after the close without throwing, and logs it at debug only', async () => {
        const logger = quietLogger();
        const db = openSqliteDb(directory, { logger });
        const users = db.ports.storage('user', NATIVE_CACHE_ROUTE, scope('c1', 'u1'), undefined);
        await users.save('u1', { id: 'u1', name: 'a' } as never);
        await db.close();

        await expect(users.load('u1')).resolves.toBeFalsy();
        await users.save('u3', { id: 'u3', name: 'c' } as never).catch(() => undefined);

        expect(logger.error).not.toHaveBeenCalled();
        expect(logger.debug).toHaveBeenCalledWith(SQLITE_DB_LATE_CALL_TAG, expect.any(String), {
            data: { message: expect.any(String) },
        });
    });

    it('has nothing to close when the file fell back to memory', async () => {
        const logger = quietLogger();
        const blocked = join(directory, 'not-a-folder');
        writeFileSync(blocked, 'x');

        const db = openSqliteDb(blocked, { logger });

        expect(db.ports.route('user')).toBe(MEMORY_DB_ROUTE);
        await expect(db.close()).resolves.toBeUndefined();
    });
});

describe('cacheSqlite', () => {
    it("is the db port's file adapter", () => {
        const adapter = cacheSqlite('/tmp/x');
        expect(adapter).toMatchObject({ id: 'db.sqlite', port: 'db' });
    });

    it('closes every database it opened, and nothing before it opened one', async () => {
        const directory = mkdtempSync(join(tmpdir(), 'runtime-node-sqlite-adapter-'));
        try {
            const { counts, open } = countingOpen();
            const adapter = cacheSqlite(directory, dir => openSqliteDb(dir, { logger: quietLogger(), open }));
            await adapter.close();
            expect(counts).toEqual({ opened: 0, closed: 0 });

            adapter.create({} as never);
            await adapter.close();
            await adapter.close();

            expect(counts).toEqual({ opened: 1, closed: 1 });
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
