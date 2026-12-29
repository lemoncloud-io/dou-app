import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { rootsFor } from '../profile/folders';
import { runEngines } from '../commands/engines';
import { enginesArgs } from '../commands/enginesArgs';
import { engineStarter } from '../hub/engineStart';
import { answeringEngine, listEngines, stopEngine, STUDIO_HOSTED } from './control';
import type { EngineProbe } from './control';
import { engineOwner, engineRecordFile, readEngineRecord, writeEngineRecord } from './record';
import type { EngineRecord } from './record';

const made: string[] = [];

afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const home = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'dou-engine-'));
    made.push(dir);
    return dir;
};

const profileIn = (root: string, name: string): string => {
    const dir = join(root, '.dou', name);
    mkdirSync(dir, { recursive: true });
    return dir;
};

const record = (pid: number, startedBy: EngineRecord['startedBy'] = 'hub'): EngineRecord => ({
    pid,
    startedBy,
    startedAt: '2026-12-11T00:00:00.000Z',
    stage: 'prod',
    version: '1.0.0',
});

const fakeEngine = (pids: Set<number>, sockets: Set<string>) => {
    const probe: EngineProbe = {
        alive: async dir => sockets.has(dir),
        pidAlive: pid => pids.has(pid),
    };
    return probe;
};

describe('engine record', () => {
    it('names who started the engine', () => {
        expect(engineOwner(['--parent-pipe', 'serve'], {})).toBe('studio');
        expect(engineOwner(['--log-file', '/x', 'serve'], { DOU_STARTED_BY: 'hub' })).toBe('hub');
        expect(engineOwner(['--log-file', '/x', 'serve'], {})).toBe('service');
        expect(engineOwner(['serve'], {})).toBe('terminal');
    });

    it('is written, read back, and removed only by the engine that wrote it', () => {
        const dir = profileIn(home(), 'prod');
        const drop = writeEngineRecord(dir, record(41));
        expect(readEngineRecord(dir)).toEqual(record(41));
        writeEngineRecord(dir, record(42));
        drop();
        expect(readEngineRecord(dir)?.pid).toBe(42);
    });

    it('ignores a malformed record', () => {
        const dir = profileIn(home(), 'prod');
        writeFileSync(engineRecordFile(dir), JSON.stringify({ pid: -1, startedBy: 'hub', stage: 'prod' }));
        expect(readEngineRecord(dir)).toBeNull();
        writeFileSync(engineRecordFile(dir), '{');
        expect(readEngineRecord(dir)).toBeNull();
    });
});

describe('listEngines', () => {
    it('lists the stage folders with their engines and drops records of dead processes', async () => {
        const root = home();
        const prod = profileIn(root, 'prod');
        const second = profileIn(root, 'prod-2');
        profileIn(root, 'dev-2');
        writeEngineRecord(prod, record(10, 'service'));
        writeEngineRecord(second, record(20));
        const entries = await listEngines(
            rootsFor(root, 'prod'),
            dir => dir === prod,
            fakeEngine(new Set([10]), new Set([prod]))
        );
        expect(entries.map(entry => [entry.folder, entry.running, entry.service, entry.engine?.pid ?? null])).toEqual([
            ['prod', true, true, 10],
            ['prod-2', false, false, null],
        ]);
        expect(existsSync(engineRecordFile(second))).toBe(false);
    });
});

describe('answeringEngine', () => {
    it('waits for the engine that answers and gives up after the limit', async () => {
        const dir = profileIn(home(), 'prod');
        let asked = 0;
        const probe: EngineProbe = { alive: async () => (asked += 1) > 1, pidAlive: () => true };
        writeEngineRecord(dir, record(11, 'studio'));
        await expect(answeringEngine(dir, { probe, waitMs: 5_000 })).resolves.toEqual(record(11, 'studio'));
        expect(asked).toBe(2);
        const silent: EngineProbe = { alive: async () => false, pidAlive: () => true };
        await expect(answeringEngine(dir, { probe: silent, waitMs: 0 })).resolves.toBeNull();
    });
});

describe('stopEngine', () => {
    it('asks a detached engine to shut down and marks the profile stopped', async () => {
        const dir = profileIn(home(), 'prod-2');
        writeEngineRecord(dir, record(20));
        const sockets = new Set([dir]);
        const stopService = jest.fn(async () => undefined);
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService,
            studio: async () => false,
            shutdown: async target => {
                sockets.delete(target);
            },
            probe: fakeEngine(new Set([20]), sockets),
            pauseMs: 1,
        });
        expect(outcome).toEqual({ ok: true, service: false, engine: 'shutdown' });
        expect(stopService).not.toHaveBeenCalled();
        expect(existsSync(join(dir, 'stopped'))).toBe(true);
    });

    it('falls back to a signal when the engine does not answer', async () => {
        const dir = profileIn(home(), 'prod-2');
        writeEngineRecord(dir, record(20));
        const sockets = new Set([dir]);
        const signal = jest.fn(() => sockets.delete(dir));
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService: async () => undefined,
            studio: async () => false,
            shutdown: async () => {
                throw new Error('no answer');
            },
            signal,
            platform: 'darwin',
            probe: fakeEngine(new Set([20]), sockets),
            pauseMs: 1,
        });
        expect(outcome).toEqual({ ok: true, service: false, engine: 'signal' });
        expect(signal).toHaveBeenCalledWith(20, 'SIGTERM');
    });

    it('refuses a profile DoU Studio has open even when Studio did not start its engine', async () => {
        const dir = profileIn(home(), 'prod');
        writeEngineRecord(dir, record(10, 'service'));
        const stopService = jest.fn(async () => undefined);
        const outcome = await stopEngine(dir, {
            serves: true,
            stopService,
            studio: async () => true,
            probe: fakeEngine(new Set([10]), new Set([dir])),
        });
        expect(outcome).toEqual({ ok: false, reason: 'studio', message: STUDIO_HOSTED });
        expect(stopService).not.toHaveBeenCalled();
        expect(existsSync(join(dir, 'stopped'))).toBe(false);
    });

    it('undoes its marker when an engine that does not answer has no process id to signal', async () => {
        const dir = profileIn(home(), 'prod-2');
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService: async () => undefined,
            studio: async () => false,
            shutdown: async () => {
                throw new Error('unknown method');
            },
            probe: fakeEngine(new Set(), new Set([dir])),
            waitMs: 5,
            pauseMs: 1,
        });
        expect(outcome.ok).toBe(false);
        expect(outcome.ok === false && outcome.message).toContain('did not answer');
        expect(existsSync(join(dir, 'stopped'))).toBe(false);
    });

    it('escalates to SIGKILL and signals the service pid when there is no record', async () => {
        const dir = profileIn(home(), 'prod-2');
        writeFileSync(join(dir, 'service.pid'), '77\n');
        const sockets = new Set([dir]);
        const signal = jest.fn((_pid: number, kind: string) => {
            if (kind === 'SIGKILL') sockets.delete(dir);
        });
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService: async () => undefined,
            studio: async () => false,
            shutdown: async () => {
                throw new Error('no answer');
            },
            signal,
            platform: 'darwin',
            probe: fakeEngine(new Set([77]), sockets),
            waitMs: 5,
            pauseMs: 1,
        });
        expect(outcome).toEqual({ ok: true, service: false, engine: 'signal' });
        expect(signal.mock.calls).toEqual([
            [77, 'SIGTERM'],
            [77, 'SIGKILL'],
        ]);
    });

    it('stops the background service first when it serves the profile', async () => {
        const dir = profileIn(home(), 'prod');
        const sockets = new Set([dir]);
        const outcome = await stopEngine(dir, {
            serves: true,
            stopService: async () => {
                sockets.delete(dir);
            },
            probe: fakeEngine(new Set(), sockets),
        });
        expect(outcome).toEqual({ ok: true, service: true, engine: 'none' });
    });

    it('refuses an engine DoU Studio runs and leaves the profile startable', async () => {
        const dir = profileIn(home(), 'prod-3');
        writeEngineRecord(dir, record(30, 'studio'));
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService: async () => undefined,
            probe: fakeEngine(new Set([30]), new Set([dir])),
        });
        expect(outcome).toEqual({ ok: false, reason: 'studio', message: STUDIO_HOSTED });
        expect(existsSync(join(dir, 'stopped'))).toBe(false);
    });

    it('reports a timeout when nothing stops the engine', async () => {
        const dir = profileIn(home(), 'prod-2');
        const outcome = await stopEngine(dir, {
            serves: false,
            stopService: async () => undefined,
            studio: async () => false,
            shutdown: async () => undefined,
            probe: fakeEngine(new Set(), new Set([dir])),
            waitMs: 5,
            pauseMs: 1,
        });
        expect(outcome.ok).toBe(false);
    });
});

describe('dou engines', () => {
    it('takes only --dev and --json, so other forms go to the full command line', () => {
        expect(enginesArgs(['engines'])).toEqual({ stage: 'prod', json: false });
        expect(enginesArgs(['--dev', 'engines', '--json'])).toEqual({ stage: 'dev', json: true });
        expect(enginesArgs(['--profile', '/x', 'engines'])).toBeNull();
        expect(enginesArgs(['stop'])).toBeNull();
    });

    it('prints one line per profile, or JSON', async () => {
        const root = home();
        const prod = profileIn(root, 'prod');
        profileIn(root, 'prod-2');
        writeEngineRecord(prod, record(10, 'service'));
        const out: string[] = [];
        const io = { out: (line: string) => out.push(line), err: () => undefined };
        const host = { platform: 'linux', home: root } as never;
        const probe = fakeEngine(new Set([10]), new Set([prod]));
        await runEngines({ io, host, stage: 'prod', json: false }, probe);
        expect(out).toEqual(['prod: running, pid 10, started by service', 'prod-2: not running']);
        out.length = 0;
        await runEngines({ io, host, stage: 'prod', json: true }, probe);
        expect(JSON.parse(out[0] ?? '{}').engines).toHaveLength(2);
    });
});

describe('engine starter after a stop', () => {
    it('spawns again once the profile is forgotten, inside the spawn grace', async () => {
        const dir = profileIn(home(), 'prod-2');
        const spawnEngine = jest.fn(async () => undefined);
        const starter = engineStarter({
            program: () => ['dou'],
            stage: 'prod',
            studioCandidates: () => [],
            stopped: () => false,
            wake: async () => 'none',
            spawnEngine,
            now: () => 1_000,
        });
        await starter.start(dir);
        await starter.start(dir);
        expect(spawnEngine).toHaveBeenCalledTimes(1);
        starter.forget?.(dir);
        await starter.start(dir);
        expect(spawnEngine).toHaveBeenCalledTimes(2);
    });
});
