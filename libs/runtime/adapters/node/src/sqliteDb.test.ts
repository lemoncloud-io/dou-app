import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DataContextProvider } from '@chatic/data-model';
import { NATIVE_CACHE_ROUTE } from '@chatic/db-bridge';
import { MEMORY_DB_ROUTE } from '@chatic/db-memory';
import type { Logger } from '@chatic/logger';

import { cacheSqlite } from './adapters';
import { SQLITE_DB_UNAVAILABLE_TAG, sqliteDbFile, sqliteDbPorts } from './sqliteDb';

const quietLogger = () =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as Logger & {
        warn: jest.Mock;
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

describe('cacheSqlite', () => {
    it("is the db port's file adapter", () => {
        const adapter = cacheSqlite('/tmp/x');
        expect(adapter).toMatchObject({ id: 'db.sqlite', port: 'db' });
    });
});
