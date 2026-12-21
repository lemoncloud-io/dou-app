import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { TABLES, TARGET_VERSION } from '@chatic/db-sqlite';
import type { SqliteDriver } from '@chatic/db-sqlite';
import type { Logger } from '@chatic/logger';

import { SQLITE_FILE_NAME, openNodeSqlite, openSqliteDatabase } from './nodeSqlite';

const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as Logger;

const tables = async (driver: SqliteDriver): Promise<string[]> =>
    (await driver.execute("SELECT name FROM sqlite_master WHERE type IN ('table','index') ORDER BY name")).rows.map(
        row => String(row.name)
    );

describe('openNodeSqlite', () => {
    let directory: string;
    let path: string;
    const open: SqliteDriver[] = [];
    const openDriver = (): SqliteDriver => {
        const driver = openNodeSqlite(path);
        open.push(driver);
        return driver;
    };

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'db-sqlite-node-'));
        path = join(directory, SQLITE_FILE_NAME);
    });

    afterEach(() => {
        for (const driver of open.splice(0)) driver.close();
        rmSync(directory, { recursive: true, force: true });
    });

    it('creates the file readable by its owner only, in WAL mode', async () => {
        const driver = openDriver();

        expect(statSync(path).mode & 0o777).toBe(0o600);
        await expect(driver.execute('PRAGMA journal_mode')).resolves.toMatchObject({
            rows: [{ journal_mode: 'wal' }],
        });
        await expect(driver.execute('PRAGMA busy_timeout')).resolves.toMatchObject({ rows: [{ timeout: 5000 }] });
    });

    it('migrates a new file to the schema the phone holds, and keeps it across a reopen', async () => {
        const database = openSqliteDatabase(logger, path);
        await expect(database.getSchemaVersion()).resolves.toBe(TARGET_VERSION);
        await database.execute('INSERT INTO users (cid, uid, id, data) VALUES (?, ?, ?, ?)', ['c', 'u', 'u1', '{}']);
        database.close();

        const reopened = openDriver();
        await expect(reopened.execute('PRAGMA user_version')).resolves.toMatchObject({
            rows: [{ user_version: TARGET_VERSION }],
        });
        await expect(reopened.execute('SELECT id FROM users')).resolves.toMatchObject({ rows: [{ id: 'u1' }] });
        await expect(tables(reopened)).resolves.toEqual(expect.arrayContaining(Object.values(TABLES)));
    });

    it('holds a call made during a transaction until the transaction ends', async () => {
        const driver = openDriver();
        await driver.execute('CREATE TABLE t (v INTEGER)');
        const order: string[] = [];
        let release!: () => void;
        const gate = new Promise<void>(resolve => {
            release = resolve;
        });

        const transaction = driver.transaction(async tx => {
            await tx.execute('INSERT INTO t (v) VALUES (1)');
            await gate;
            order.push('transaction');
            throw new Error('roll back');
        });
        const outside = driver.execute('INSERT INTO t (v) VALUES (2)').then(() => order.push('outside'));

        await Promise.resolve();
        release();
        await expect(transaction).rejects.toThrow('roll back');
        await outside;

        expect(order).toEqual(['transaction', 'outside']);
        await expect(driver.execute('SELECT v FROM t')).resolves.toMatchObject({ rows: [{ v: 2 }] });
    });

    it('binds booleans as 0 and 1, and a bare ArrayBuffer as a blob rather than NULL', async () => {
        const driver = openDriver();
        await driver.execute('CREATE TABLE t (flag INTEGER, bytes BLOB, missing TEXT)');
        const bytes = new Uint8Array([1, 2, 3]);

        await driver.execute('INSERT INTO t VALUES (?, ?, ?)', [true, bytes.buffer, undefined as never]);
        await driver.execute('INSERT INTO t VALUES (?, ?, ?)', [false, new Uint8Array([4]), null]);

        const { rows } = await driver.execute('SELECT flag, bytes, missing FROM t ORDER BY flag DESC');
        expect(rows.map(row => row.flag)).toEqual([1, 0]);
        expect(Array.from(rows[0].bytes as Uint8Array)).toEqual([1, 2, 3]);
        expect(Array.from(rows[1].bytes as Uint8Array)).toEqual([4]);
        expect(rows[0].missing).toBeNull();
    });

    it('runs a batch in one transaction, row lists included, and reports the rows it changed', async () => {
        const driver = openDriver();

        await expect(
            driver.executeBatch([
                ['CREATE TABLE t (v INTEGER UNIQUE)'],
                ['INSERT INTO t (v) VALUES (?)', [1]],
                ['INSERT INTO t (v) VALUES (?)', [[2], [3]]],
            ])
        ).resolves.toEqual({ rowsAffected: 3 });

        await expect(
            driver.executeBatch([
                ['INSERT INTO t (v) VALUES (?)', [4]],
                ['INSERT INTO t (v) VALUES (?)', [1]],
            ])
        ).rejects.toThrow(/UNIQUE/);
        await expect(driver.execute('SELECT COUNT(*) AS n FROM t')).resolves.toMatchObject({ rows: [{ n: 3 }] });
    });

    it('reports changed rows and the inserted row id for a write', async () => {
        const driver = openDriver();
        await driver.execute('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');

        await expect(driver.execute("INSERT INTO t (v) VALUES ('a')")).resolves.toEqual({
            rows: [],
            rowsAffected: 1,
            insertId: 1,
        });
        await expect(driver.execute("UPDATE t SET v = 'b'")).resolves.toMatchObject({ rowsAffected: 1 });
    });

    it('lets a second connection on the same file read what the first wrote', async () => {
        const first = openDriver();
        const second = openDriver();
        await first.execute('CREATE TABLE t (v INTEGER)');
        await first.execute('INSERT INTO t (v) VALUES (7)');

        await expect(second.execute('SELECT v FROM t')).resolves.toMatchObject({ rows: [{ v: 7 }] });
    });

    it('closes after the calls already queued have run', async () => {
        const driver = openNodeSqlite(path);
        const pending = driver.execute('SELECT 1 AS one');
        driver.close();

        await expect(pending).resolves.toMatchObject({ rows: [{ one: 1 }] });
        await expect(driver.execute('SELECT 1')).rejects.toThrow();
    });
});
