import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { writeAtomic } from '../profile/folders';
import { PARENT_PIPE_FLAG } from '../parentPipe';
import { logFileArgument } from '../serviceLog';
import type { Stage } from '../stage/presets';

export const ENGINE_FILE = 'engine.json';
export const STARTED_BY_ENV = 'DOU_STARTED_BY';
export const PUSH_ENV = 'DOU_PUSH';

export type EngineOwner = 'studio' | 'hub' | 'service' | 'terminal';

export interface EngineRecord {
    pid: number;
    startedBy: EngineOwner;
    startedAt: string;
    stage: Stage;
    version: string;
}

const OWNERS: readonly EngineOwner[] = ['studio', 'hub', 'service', 'terminal'];

export const engineRecordFile = (profile: string): string => join(profile, ENGINE_FILE);

export const engineOwner = (argv: readonly string[], env: Record<string, string | undefined>): EngineOwner => {
    if (argv.includes(PARENT_PIPE_FLAG)) return 'studio';
    if (env[STARTED_BY_ENV] === 'hub') return 'hub';
    return logFileArgument([...argv]) === undefined ? 'terminal' : 'service';
};

export const readEngineRecord = (profile: string): EngineRecord | null => {
    let value: unknown;
    try {
        value = JSON.parse(readFileSync(engineRecordFile(profile), 'utf8'));
    } catch {
        return null;
    }
    if (typeof value !== 'object' || value === null) return null;
    const record = value as Partial<EngineRecord>;
    if (typeof record.pid !== 'number' || !Number.isInteger(record.pid) || record.pid <= 0) return null;
    if (!OWNERS.includes(record.startedBy as EngineOwner)) return null;
    if (record.stage !== 'dev' && record.stage !== 'prod') return null;
    return {
        pid: record.pid,
        startedBy: record.startedBy as EngineOwner,
        startedAt: typeof record.startedAt === 'string' ? record.startedAt : '',
        stage: record.stage,
        version: typeof record.version === 'string' ? record.version : '',
    };
};

export const writeEngineRecord = (profile: string, record: EngineRecord): (() => void) => {
    try {
        writeAtomic(engineRecordFile(profile), `${JSON.stringify(record)}\n`);
    } catch {
        return () => undefined;
    }
    return () => {
        if (readEngineRecord(profile)?.pid === record.pid) rmSync(engineRecordFile(profile), { force: true });
    };
};

export const removeEngineRecord = (profile: string, pid: number): void => {
    if (readEngineRecord(profile)?.pid === pid) rmSync(engineRecordFile(profile), { force: true });
};

export const processAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
};
