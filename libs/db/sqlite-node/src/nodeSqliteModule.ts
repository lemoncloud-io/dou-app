export type NodeSqliteValue = null | number | bigint | string | Uint8Array;

interface NodeSqliteRunResult {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
}

export interface NodeSqliteStatement {
    all(...params: NodeSqliteValue[]): Array<Record<string, NodeSqliteValue>>;
    run(...params: NodeSqliteValue[]): NodeSqliteRunResult;
}

export interface NodeSqliteDatabase {
    exec(sql: string): void;
    prepare(sql: string): NodeSqliteStatement;
    close(): void;
}

interface NodeSqliteModule {
    DatabaseSync: new (path: string) => NodeSqliteDatabase;
}

type EmitWarning = (warning: string | Error, ...rest: unknown[]) => void;

const FILTER_MARK = Symbol.for('chatic.db-sqlite-node.warning-filter');

const warningType = (warning: string | Error, rest: unknown[]): string | undefined => {
    if (warning instanceof Error) return warning.name;
    const [typeOrOptions] = rest;
    if (typeof typeOrOptions === 'string') return typeOrOptions;
    if (typeOrOptions && typeof typeOrOptions === 'object') {
        const type = (typeOrOptions as { type?: unknown }).type;
        return typeof type === 'string' ? type : undefined;
    }
    return undefined;
};

export const isSqliteExperimentalWarning = (warning: string | Error, ...rest: unknown[]): boolean => {
    const message = warning instanceof Error ? warning.message : warning;
    return warningType(warning, rest) === 'ExperimentalWarning' && /\bSQLite\b/.test(message);
};

export const filterSqliteExperimentalWarning = (): void => {
    const current = process.emitWarning as EmitWarning & { [FILTER_MARK]?: true };
    if (current[FILTER_MARK]) return;
    const filtered = function (this: unknown, warning: string | Error, ...rest: unknown[]) {
        if (isSqliteExperimentalWarning(warning, ...rest)) return;
        current.call(process, warning, ...rest);
    } as EmitWarning & { [FILTER_MARK]?: true };
    filtered[FILTER_MARK] = true;
    process.emitWarning = filtered as typeof process.emitWarning;
};

export const loadNodeSqlite = (): NodeSqliteModule => {
    filterSqliteExperimentalWarning();
    const host = process as unknown as { getBuiltinModule?: (id: string) => unknown };
    const loaded = host.getBuiltinModule?.('node:sqlite') as NodeSqliteModule | undefined;
    if (!loaded?.DatabaseSync) {
        throw Object.assign(new Error(`node:sqlite is not available in Node ${process.version}`), {
            code: 'ERR_NODE_SQLITE_UNAVAILABLE',
        });
    }
    return loaded;
};
