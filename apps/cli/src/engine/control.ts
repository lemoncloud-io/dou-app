import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { profileKey } from '../connect/claude';
import { studioShell } from '../hub/engineStart';
import type { ProfileRoots } from '../profile/folders';
import { stageFolders } from '../profile/folders';
import { engineAlive, openUpstream } from '../hub/upstream';
import { shellLink } from '../mcp/shellLink';
import { clearStopped, isStopped, markStopped } from '../service/agent';
import { servicePidFile } from '../serviceLog';
import { processAlive, readEngineRecord, removeEngineRecord } from './record';
import type { EngineRecord } from './record';

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export interface EngineEntry {
    profile: string;
    folder: string;
    running: boolean;
    stopped: boolean;
    service: boolean;
    engine: EngineRecord | null;
}

export interface EngineProbe {
    alive: (dir: string) => Promise<boolean>;
    pidAlive: (pid: number) => boolean;
}

export const defaultProbe: EngineProbe = { alive: engineAlive, pidAlive: processAlive };

export const describeEngine = async (
    dir: string,
    serves: (dir: string) => boolean,
    probe: EngineProbe = defaultProbe
): Promise<EngineEntry> => {
    let engine = readEngineRecord(dir);
    if (engine && !probe.pidAlive(engine.pid)) {
        removeEngineRecord(dir, engine.pid);
        engine = null;
    }
    return {
        profile: dir,
        folder: basename(dir),
        running: await probe.alive(dir),
        stopped: isStopped(dir),
        service: serves(dir),
        engine,
    };
};

export const waitUntilUnserved = async (
    dir: string,
    signal: AbortSignal,
    { probe = defaultProbe, everyMs = 1_000 }: { probe?: EngineProbe; everyMs?: number } = {}
): Promise<void> => {
    while (!signal.aborted && (await probe.alive(dir))) await pause(everyMs);
};

export const answeringEngine = async (
    dir: string,
    { probe = defaultProbe, waitMs = 10_000 }: { probe?: EngineProbe; waitMs?: number } = {}
): Promise<EngineRecord | null> => {
    const deadline = Date.now() + waitMs;
    for (;;) {
        const { running, engine } = await describeEngine(dir, () => false, probe);
        if (running && engine) return engine;
        if (Date.now() >= deadline) return null;
        await pause(100);
    }
};

export const listEngines = (
    roots: ProfileRoots,
    serves: (dir: string) => boolean,
    probe: EngineProbe = defaultProbe
): Promise<EngineEntry[]> => Promise.all(stageFolders(roots).map(dir => describeEngine(dir, serves, probe)));

export const studioHosts = async (dir: string, candidates: string[]): Promise<boolean> => {
    const studio = await studioShell([dir, ...candidates]);
    if (!studio) return false;
    if (profileKey(studio) === profileKey(dir)) return true;
    try {
        const listed = (await shellLink(studio, 2_000)('profiles.list')) as { profiles?: { dir?: unknown }[] };
        return (listed.profiles ?? []).some(
            entry => typeof entry.dir === 'string' && profileKey(entry.dir) === profileKey(dir)
        );
    } catch {
        return false;
    }
};

export type StopOutcome =
    | { ok: true; service: boolean; engine: 'shutdown' | 'signal' | 'none' }
    | { ok: false; reason: 'studio' | 'timeout'; message: string };

export interface StopDeps {
    serves: boolean;
    stopService: () => Promise<void>;
    studio?: (dir: string) => Promise<boolean>;
    shutdown?: (dir: string) => Promise<void>;
    signal?: (pid: number, kind: 'SIGTERM' | 'SIGKILL') => void;
    probe?: EngineProbe;
    platform?: NodeJS.Platform;
    waitMs?: number;
    pauseMs?: number;
}

export const STOP_WAIT_MS = 10_000;
const UNANSWERED_WAIT_MS = 2_000;

export const STUDIO_HOSTED =
    'DoU Studio has this profile open and would start it again. Close the profile in Studio, or quit Studio.';

const shutdownOverSocket = async (dir: string): Promise<void> => {
    const upstream = await openUpstream(dir, () => undefined, { name: 'dou-stop', version: '1' });
    try {
        await upstream.request('dou/shutdown', {}, 5_000);
    } finally {
        upstream.close();
    }
};

const sendSignal = (pid: number, kind: 'SIGTERM' | 'SIGKILL'): void => {
    try {
        process.kill(pid, kind);
    } catch {
        return;
    }
};

const servicePid = (dir: string): number | undefined => {
    try {
        const pid = Number.parseInt(readFileSync(servicePidFile(dir), 'utf8').trim(), 10);
        return Number.isInteger(pid) && pid > 0 ? pid : undefined;
    } catch {
        return undefined;
    }
};

const gone = async (dir: string, probe: EngineProbe, waitMs: number, pauseMs: number): Promise<boolean> => {
    const deadline = Date.now() + waitMs;
    for (;;) {
        if (!(await probe.alive(dir))) return true;
        if (Date.now() >= deadline) return false;
        await pause(pauseMs);
    }
};

export const stopEngine = async (dir: string, deps: StopDeps): Promise<StopOutcome> => {
    const probe = deps.probe ?? defaultProbe;
    const waitMs = deps.waitMs ?? STOP_WAIT_MS;
    const pauseMs = deps.pauseMs ?? 200;
    const platform = deps.platform ?? process.platform;
    const signal = deps.signal ?? sendSignal;
    const record = readEngineRecord(dir);
    const studioRecord = record?.startedBy === 'studio' && probe.pidAlive(record.pid) && (await probe.alive(dir));
    if (studioRecord || (await (deps.studio ?? (target => studioHosts(target, [])))(dir))) {
        return { ok: false, reason: 'studio', message: STUDIO_HOSTED };
    }
    const wasStopped = isStopped(dir);
    markStopped(dir);
    if (deps.serves) await deps.stopService();
    if (!(await probe.alive(dir))) return { ok: true, service: deps.serves, engine: 'none' };
    let answered = false;
    try {
        await (deps.shutdown ?? shutdownOverSocket)(dir);
        answered = true;
    } catch {
        answered = false;
    }
    if (await gone(dir, probe, answered ? waitMs : Math.min(waitMs, UNANSWERED_WAIT_MS), pauseMs)) {
        return { ok: true, service: deps.serves, engine: 'shutdown' };
    }
    const pid = readEngineRecord(dir)?.pid ?? servicePid(dir);
    if (pid !== undefined && probe.pidAlive(pid) && platform !== 'win32') {
        signal(pid, 'SIGTERM');
        if (await gone(dir, probe, waitMs, pauseMs)) return { ok: true, service: deps.serves, engine: 'signal' };
        signal(pid, 'SIGKILL');
        if (await gone(dir, probe, Math.min(waitMs, UNANSWERED_WAIT_MS), pauseMs)) {
            return { ok: true, service: deps.serves, engine: 'signal' };
        }
    }
    if (!wasStopped) clearStopped(dir);
    return {
        ok: false,
        reason: 'timeout',
        message: answered
            ? `The DoU engine for ${dir} did not stop within ${Math.round(waitMs / 1000)} s.`
            : `The DoU engine for ${dir} did not answer the request to stop, and no process id to signal was found. Stop that dou serve by hand.`,
    };
};
