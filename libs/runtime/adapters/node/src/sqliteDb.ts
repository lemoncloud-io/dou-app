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

export const sqliteDbPorts = (
    directory: string,
    { open = openSqliteDatabase, logger = defaultLogger }: SqliteDbOptions = {}
): DbPort => {
    const path = sqliteDbFile(directory);
    let database: ISqliteDatabase;
    try {
        database = open(logger, path);
    } catch (error) {
        logger.warn(SQLITE_DB_UNAVAILABLE_TAG, '[sqliteDb] could not open the database file — using memory', {
            data: { path, code: errorCode(error) },
        });
        return memoryDbPorts();
    }
    const services = createSqliteCacheServices(logger, database);
    const handlers = createCacheMessageHandlers({ crud: () => services.crud, search: () => services.search, logger });
    return nativeLocalCachePorts(createInProcessCacheClient(handlers));
};
