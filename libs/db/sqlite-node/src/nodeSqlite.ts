import { chmodSync, closeSync, openSync } from 'node:fs';

import { SqliteDatabase } from '@chatic/db-sqlite';
import type {
    SqlBatchResult,
    SqlBatchTuple,
    SqliteDriver,
    SqliteExecutor,
    SqlQueryResult,
    SqlScalar,
} from '@chatic/db-sqlite';
import type { Logger } from '@chatic/logger';

import { loadNodeSqlite } from './nodeSqliteModule';
import type { NodeSqliteDatabase, NodeSqliteValue } from './nodeSqliteModule';

export const SQLITE_FILE_NAME = 'dou.sqlite';

export const BUSY_TIMEOUT_MS = 5_000;

const FILE_MODE = 0o600;

const WRITER = /^\s*(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|REINDEX|VACUUM|ANALYZE)\b/i;

const RETURNING = /\bRETURNING\b/i;

const isArrayBuffer = (value: unknown): value is ArrayBuffer =>
    Object.prototype.toString.call(value) === '[object ArrayBuffer]';

export const toNodeSqliteValue = (value: SqlScalar | undefined): NodeSqliteValue => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (isArrayBuffer(value)) return new Uint8Array(value);
    return value as NodeSqliteValue;
};

const run = (db: NodeSqliteDatabase, query: string, params: SqlScalar[] = []): SqlQueryResult => {
    const statement = db.prepare(query);
    const values = params.map(toNodeSqliteValue);
    if (!WRITER.test(query) || RETURNING.test(query)) {
        const rows = statement.all(...values) as SqlQueryResult['rows'];
        return { rows, rowsAffected: RETURNING.test(query) ? rows.length : 0 };
    }
    const { changes, lastInsertRowid } = statement.run(...values);
    return { rows: [], rowsAffected: Number(changes), insertId: Number(lastInsertRowid) };
};

const isRowList = (params: SqlScalar[] | SqlScalar[][]): params is SqlScalar[][] => Array.isArray(params[0]);

const rollbackUnlessEnded = (db: NodeSqliteDatabase): void => {
    try {
        db.exec('ROLLBACK');
    } catch {
        return;
    }
};

const inTransaction = async <T>(db: NodeSqliteDatabase, body: () => Promise<T> | T): Promise<T> => {
    db.exec('BEGIN IMMEDIATE');
    try {
        const result = await body();
        db.exec('COMMIT');
        return result;
    } catch (error) {
        rollbackUnlessEnded(db);
        throw error;
    }
};

const ensurePrivateFile = (path: string): void => {
    if (path === ':memory:' || path === '') return;
    closeSync(openSync(path, 'a', FILE_MODE));
    chmodSync(path, FILE_MODE);
};

export const openNodeSqlite = (path: string): SqliteDriver => {
    const { DatabaseSync } = loadNodeSqlite();
    ensurePrivateFile(path);
    const db = new DatabaseSync(path);
    try {
        db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
        db.exec('PRAGMA journal_mode = WAL');
    } catch (error) {
        db.close();
        throw error;
    }

    let tail: Promise<unknown> = Promise.resolve();
    let pending = 0;
    let closeRequested = false;
    let closed = false;

    const closeNow = (): void => {
        if (closed) return;
        closed = true;
        db.close();
    };

    const serial = <T>(task: () => Promise<T> | T): Promise<T> => {
        if (closeRequested) {
            return Promise.reject(Object.assign(new Error('the database is closed'), { code: 'ERR_SQLITE_CLOSED' }));
        }
        pending += 1;
        const next = tail.then(task);
        const settled = next.then(
            () => undefined,
            () => undefined
        );
        tail = settled.then(() => {
            pending -= 1;
            if (closeRequested && pending === 0) closeNow();
        });
        return next;
    };

    const direct: SqliteExecutor = {
        execute: async (query, params) => run(db, query, params),
    };

    return {
        execute: (query, params) => serial(() => run(db, query, params)),
        executeBatch: (commands: SqlBatchTuple[]): Promise<SqlBatchResult> =>
            serial(() =>
                inTransaction(db, () => {
                    let rowsAffected = 0;
                    for (const [query, params] of commands) {
                        const rows = params === undefined ? [[]] : isRowList(params) ? params : [params];
                        for (const row of rows) rowsAffected += run(db, query, row).rowsAffected;
                    }
                    return { rowsAffected };
                })
            ),
        transaction: fn => serial(() => inTransaction(db, () => fn(direct))),
        close: () => {
            closeRequested = true;
            if (pending === 0) closeNow();
        },
    };
};

export const openSqliteDatabase = (logger: Logger, path: string): SqliteDatabase =>
    new SqliteDatabase(logger, openNodeSqlite(path));
