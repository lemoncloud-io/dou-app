import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { deployMiniApp } from './deploy';
import type { DeployDeps, MiniAppDeployInput, MiniAppDeployed } from './deploy';
import { DeployError } from './errors';
import type { DeployStage } from './errors';
import { RECEIPTS_FOLDER } from './upload';

export const HISTORY_FILE = 'deploys.json';
export const HISTORY_LIMIT = 100;

export type DeployBy = 'person' | 'agent';
export type RunState = 'running' | 'completed' | 'failed' | 'unknown';

export interface DeployRun {
    id: string;
    by: DeployBy;
    state: RunState;
    step: DeployStage | null;
    startedAt: string;
    finishedAt: string | null;
    folder: string;
    project: string | null;
    stage: string | null;
    region: string | null;
    profile: string | null;
    url: string | null;
    deployId: string | null;
    receipt: string | null;
    reason: string | null;
    message: string | null;
    files: number | null;
    bytes: number | null;
}

export interface ReceiptSummary {
    status: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    url: string | null;
    deployId: string | null;
    reason: string | null;
    steps: { tool: string; state: string; http: number | null; ms: number | null }[];
}

export interface DeployHistory {
    start(by: DeployBy, input: MiniAppDeployInput): DeployRun;
    step(id: string, stage: DeployStage): void;
    finish(id: string, outcome: { deployed: MiniAppDeployed } | { error: unknown }): Promise<DeployRun>;
    get(id: string): DeployRun | undefined;
    latest(): DeployRun | undefined;
    list(filter?: { limit?: number; project?: string }): DeployRun[];
    running(folder: string): DeployRun | undefined;
    saved(): Promise<void>;
}

export interface HistoryOptions {
    dir: string;
    now?: () => Date;
    newId?: () => string;
    limit?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const STATES: readonly RunState[] = ['running', 'completed', 'failed', 'unknown'];

const asRun = (value: unknown): DeployRun | undefined => {
    if (!isRecord(value) || typeof value.id !== 'string' || typeof value.folder !== 'string') return undefined;
    const state = STATES.includes(value.state as RunState) ? (value.state as RunState) : 'unknown';
    return {
        id: value.id,
        by: value.by === 'agent' ? 'agent' : 'person',
        state,
        step: text(value.step) as DeployStage | null,
        startedAt: text(value.startedAt) ?? new Date(0).toISOString(),
        finishedAt: text(value.finishedAt),
        folder: value.folder,
        project: text(value.project),
        stage: text(value.stage),
        region: text(value.region),
        profile: text(value.profile),
        url: text(value.url),
        deployId: text(value.deployId),
        receipt: text(value.receipt),
        reason: text(value.reason),
        message: text(value.message),
        files: count(value.files),
        bytes: count(value.bytes),
    };
};

const ENGINE_STOPPED = 'The engine stopped while this deploy ran; read its receipt before deploying again.';

const load = (file: string): DeployRun[] => {
    try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const runs = isRecord(parsed) && Array.isArray(parsed.runs) ? parsed.runs : [];
        return runs
            .map(asRun)
            .filter((run): run is DeployRun => run !== undefined)
            .map(run =>
                run.state === 'running'
                    ? { ...run, state: 'unknown', reason: 'engine-stopped', message: ENGINE_STOPPED }
                    : run
            );
    } catch {
        return [];
    }
};

const isAfter = (stamp: unknown, since: string): boolean =>
    typeof stamp === 'string' && Date.parse(stamp) >= Date.parse(since) - 1_000;

export const findReceipt = async (run: Pick<DeployRun, 'folder' | 'project' | 'startedAt'>): Promise<string | null> => {
    const base = join(dirname(resolve(run.folder)), RECEIPTS_FOLDER);
    const names = (await readdir(base).catch(() => [] as string[]))
        .filter(name => name.startsWith('run-'))
        .sort()
        .reverse();
    for (const name of names) {
        const file = join(base, name, 'receipt.json');
        const receipt = await readFile(file, 'utf8')
            .then(body => JSON.parse(body) as unknown)
            .catch(() => undefined);
        if (!isRecord(receipt) || !isAfter(receipt.startedAt, run.startedAt)) continue;
        if (run.project && receipt.project !== run.project) continue;
        return file;
    }
    return null;
};

export const readReceiptSummary = async (file: string): Promise<ReceiptSummary | null> => {
    const receipt = await readFile(file, 'utf8')
        .then(body => JSON.parse(body) as unknown)
        .catch(() => undefined);
    if (!isRecord(receipt)) return null;
    const steps = Array.isArray(receipt.steps) ? receipt.steps.filter(isRecord) : [];
    return {
        status: text(receipt.status),
        startedAt: text(receipt.startedAt),
        finishedAt: text(receipt.finishedAt),
        url: text(receipt.url),
        deployId: text(receipt.deployId),
        reason: text(receipt.reason),
        steps: steps.map(s => ({
            tool: text(s.tool) ?? '',
            state: text(s.state) ?? '',
            http: count(s.http),
            ms: count(s.ms),
        })),
    };
};

const firstLine = (message: string): string => message.split('\n')[0] ?? message;

export const createDeployHistory = ({
    dir,
    now = () => new Date(),
    newId = () => randomUUID().slice(0, 8),
    limit = HISTORY_LIMIT,
}: HistoryOptions): DeployHistory => {
    const file = join(dir, HISTORY_FILE);
    let runs: DeployRun[] | undefined;
    let writing: Promise<void> = Promise.resolve();
    const all = (): DeployRun[] => (runs ??= load(file));
    const save = (): Promise<void> => {
        const body = `${JSON.stringify({ runs: all().slice(0, limit) }, null, 2)}\n`;
        const tmp = `${file}.${process.pid}.tmp`;
        writing = writing
            .then(() => mkdir(dir, { recursive: true }))
            .then(() => writeFile(tmp, body, { mode: 0o600 }))
            .then(() => rename(tmp, file))
            .catch(() => undefined);
        return writing;
    };
    const replace = (next: DeployRun): DeployRun => {
        runs = all().map(run => (run.id === next.id ? next : run));
        return next;
    };
    return {
        start(by, input) {
            const run: DeployRun = {
                id: newId(),
                by,
                state: 'running',
                step: 'input',
                startedAt: now().toISOString(),
                finishedAt: null,
                folder: input.folder ? resolve(input.folder) : '',
                project: input.project ?? null,
                stage: input.stage ?? null,
                region: input.region ?? null,
                profile: input.profile ?? null,
                url: null,
                deployId: null,
                receipt: input.resume ?? null,
                reason: null,
                message: null,
                files: null,
                bytes: null,
            };
            runs = [run, ...all()].slice(0, limit);
            void save();
            return run;
        },
        step(id, stage) {
            const run = all().find(r => r.id === id);
            if (run && run.state === 'running') replace({ ...run, step: stage });
        },
        async finish(id, outcome) {
            const run = all().find(r => r.id === id);
            if (!run) throw new Error(`no deploy run ${id}`);
            const finishedAt = now().toISOString();
            let next: DeployRun;
            if ('deployed' in outcome) {
                const d = outcome.deployed;
                next = {
                    ...run,
                    state: 'completed',
                    finishedAt,
                    project: d.project,
                    stage: d.stage,
                    region: d.region,
                    profile: d.profile,
                    url: d.url,
                    deployId: d.deployId,
                    receipt: d.receipt,
                    files: d.files,
                    bytes: d.bytes,
                };
            } else {
                const { error } = outcome;
                const known = error instanceof DeployError;
                next = {
                    ...run,
                    state: known && error.code === 3 ? 'unknown' : 'failed',
                    step: known ? error.stage : run.step,
                    finishedAt,
                    reason: known ? error.reason : 'unexpected',
                    message: error instanceof Error ? firstLine(error.message) : String(error),
                    receipt: run.receipt ?? (await findReceipt(run)),
                };
            }
            replace(next);
            await save();
            return next;
        },
        get: id => all().find(run => run.id === id),
        latest: () => all()[0],
        list: ({ limit: most = 20, project } = {}) =>
            all()
                .filter(run => !project || run.project === project)
                .slice(0, Math.max(1, Math.min(most, limit))),
        running: folder => all().find(run => run.state === 'running' && run.folder === resolve(folder)),
        saved: () => writing,
    };
};

export const runDeploy = (
    history: DeployHistory,
    by: DeployBy,
    input: MiniAppDeployInput,
    deps: DeployDeps
): { run: DeployRun; result: Promise<MiniAppDeployed>; done: Promise<DeployRun> } => {
    const run = history.start(by, input);
    const result = deployMiniApp(input, {
        ...deps,
        onStep: stage => {
            deps.onStep?.(stage);
            history.step(run.id, stage);
        },
    });
    const done = result.then(
        deployed => history.finish(run.id, { deployed }),
        error => history.finish(run.id, { error })
    );
    return { run, result, done };
};
