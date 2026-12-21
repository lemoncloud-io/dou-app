import { join } from 'node:path';

import type { DbPort } from '@chatic/data-local';
import { createInProcessCacheClient, nativeLocalCachePorts } from '@chatic/db-bridge';
import { memoryDbPorts } from '@chatic/db-memory';
import { createCacheMessageHandlers, createSqliteCacheServices } from '@chatic/db-sqlite';
import type { ISqliteDatabase } from '@chatic/db-sqlite';
import { SQLITE_FILE_NAME, openSqliteDatabase } from '@chatic/db-sqlite-node';
import { logger as defaultLogger } from '@chatic/logger';
import type { Logger } from '@chatic/logger';

export const SQLITE_DB_UNAVAILABLE_TAG = 'db.sqlite_unavailable';

export const SQLITE_DB_LATE_CALL_TAG = 'db.sqlite_late_call';

export interface SqliteDbOptions {
    open?: (logger: Logger, path: string) => ISqliteDatabase;
    logger?: Logger;
}

const errorCode = (error: unknown): string => {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === 'string' || typeof code === 'number') return String(code);
    return error instanceof Error ? error.name : typeof error;
};

export const sqliteDbFile = (directory: string): string => join(directory, SQLITE_FILE_NAME);

export interface SqliteDb {
    ports: DbPort;
    close(): Promise<void>;
}

const quietAfterClose = (logger: Logger, closed: () => boolean): Logger => ({
    debug: (tag: string, message: string, data?: unknown) => logger.debug(tag, message, data),
    info: (tag: string, message: string, data?: unknown) => logger.info(tag, message, data),
    warn: (tag: string, message: string, data?: unknown) => logger.warn(tag, message, data),
    error: (tag: string, message: string, error?: unknown) => {
        if (!closed()) return logger.error(tag, message, error);
        logger.debug(SQLITE_DB_LATE_CALL_TAG, '[sqliteDb] a cache call arrived after the database closed', {
            data: { message },
        });
    },
});

export const openSqliteDb = (
    directory: string,
    { open = openSqliteDatabase, logger = defaultLogger }: SqliteDbOptions = {}
): SqliteDb => {
    const path = sqliteDbFile(directory);
    let database: ISqliteDatabase;
    try {
        database = open(logger, path);
    } catch (error) {
        logger.warn(SQLITE_DB_UNAVAILABLE_TAG, '[sqliteDb] could not open the database file — using memory', {
            data: { path, code: errorCode(error) },
        });
        return { ports: memoryDbPorts(), close: async () => undefined };
    }
    let closing: Promise<void> | null = null;
    const quiet = quietAfterClose(logger, () => closing !== null);
    const services = createSqliteCacheServices(quiet, database);
    const handlers = createCacheMessageHandlers({
        crud: () => services.crud,
        search: () => services.search,
        logger: quiet,
    });
    const drainThenClose = async (): Promise<void> => {
        await database.execute('SELECT 1').catch(() => undefined);
        database.close();
    };
    return {
        ports: nativeLocalCachePorts(createInProcessCacheClient(handlers)),
        close: () => (closing ??= drainThenClose()),
    };
};

export const sqliteDbPorts = (directory: string, options: SqliteDbOptions = {}): DbPort =>
    openSqliteDb(directory, options).ports;
