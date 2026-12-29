import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { writeAtomic } from '../profile/folders';
import type { Stage } from '../stage/presets';
import type { ServiceHost } from './host';
import {
    bootout,
    bootstrap,
    findPlistsForProfile,
    isLoaded,
    labelOfPlist,
    launchAgentsDir,
    plistPath,
    renderPlist,
    serviceLabel,
    servesProfile,
    stableProgram,
    unload,
} from './launchd';
import {
    addRunEntry,
    createTask,
    deleteRunEntry,
    deleteTask,
    enableTask,
    encodeTask,
    endTask,
    findTasksForProfile,
    hasRunEntry,
    killEngine,
    nameOfTaskFile,
    profileOfTask,
    renderTask,
    runTask,
    taskCommand,
    taskFile,
    taskName,
    taskServesProfile,
    taskState,
    tasksDir,
} from './windows';
import type { Via } from './windows';

export interface AgentTarget {
    profile: string;
    stage: Stage;
}

export type StartResult =
    | { ok: true; label: string; file: string; replaced: string[]; via: 'launchd' | Via; note?: string }
    | { ok: false; message: string };

export const logFileFor = (profile: string): string => join(profile, 'logs', 'cli.log');

export const stoppedMarker = (profile: string): string => join(profile, 'stopped');

export const isStopped = (profile: string): boolean => existsSync(stoppedMarker(profile));

export const markStopped = (profile: string): void => {
    mkdirSync(profile, { recursive: true });
    writeFileSync(stoppedMarker(profile), `${new Date().toISOString()}\n`, { mode: 0o600 });
};

export const clearStopped = (profile: string): void => rmSync(stoppedMarker(profile), { force: true });

const failure = (what: string, result: { code: number; stderr: string }): string =>
    `${what} failed: ${result.stderr.trim() || `exit ${result.code}`}`;

const unloadService = async (host: ServiceHost, label: string): Promise<string | null> => {
    const { gone, stderr } = await unload(host.exec, host.uid, label, { waitMs: host.unloadWaitMs });
    if (gone) return null;
    return `The running service ${label} did not stop in time${stderr ? ` (${stderr})` : ''}.`;
};

const againInAMoment = (held: string): StartResult => ({
    ok: false,
    message: `${held} Run the same command again in a moment.`,
});

const programFor = (host: ServiceHost): string[] | { message: string } => {
    try {
        return stableProgram(host.execPath, host.argv1, host.platform);
    } catch (error) {
        return { message: error instanceof Error ? error.message : String(error) };
    }
};

const startLaunchd = async (host: ServiceHost, { profile, stage }: AgentTarget): Promise<StartResult> => {
    const program = programFor(host);
    if (!Array.isArray(program)) return { ok: false, message: program.message };
    mkdirSync(join(profile, 'logs'), { recursive: true });
    const label = serviceLabel(stage);
    const plist = plistPath(host.home, stage);
    const dir = launchAgentsDir(host.home);
    mkdirSync(dir, { recursive: true });
    const replaced = findPlistsForProfile(dir, profile).filter(file => file !== plist);
    for (const other of replaced) {
        const held = await unloadService(host, labelOfPlist(other));
        if (held !== null) return againInAMoment(held);
    }
    if (await isLoaded(host.exec, host.uid, label)) {
        const held = await unloadService(host, label);
        if (held !== null) return againInAMoment(held);
    }
    writeAtomic(plist, renderPlist({ label, program, profile, stage, logFile: logFileFor(profile) }));
    chmodSync(plist, 0o644);
    for (const other of replaced) rmSync(other, { force: true });
    const result = await bootstrap(host.exec, host.uid, plist);
    if (result.code !== 0) return { ok: false, message: failure('launchctl bootstrap', result) };
    return { ok: true, label, file: plist, replaced, via: 'launchd' };
};

const removeWindows = async (host: ServiceHost, name: string): Promise<void> => {
    await deleteTask(host.exec, name);
    await deleteRunEntry(host.exec, name);
};

const startWindows = async (host: ServiceHost, { profile, stage }: AgentTarget): Promise<StartResult> => {
    const program = programFor(host);
    if (!Array.isArray(program)) return { ok: false, message: program.message };
    if (host.user === undefined) return { ok: false, message: 'Windows did not say who is signed in (USERNAME).' };
    const name = taskName(stage);
    const file = taskFile(host.home, stage);
    let xml: string;
    try {
        xml = renderTask({ stage, user: host.user, program, profile, logFile: logFileFor(profile), start: new Date() });
    } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    mkdirSync(join(profile, 'logs'), { recursive: true });
    const dir = tasksDir(host.home);
    mkdirSync(dir, { recursive: true });
    const replaced = findTasksForProfile(dir, profile).filter(other => other !== file);
    for (const other of replaced) {
        await removeWindows(host, nameOfTaskFile(other));
        rmSync(other, { force: true });
    }
    await removeWindows(host, name);
    await killEngine(host.exec, profile);
    writeFileSync(file, encodeTask(xml));
    const created = await createTask(host.exec, name, file);
    if (created.code === 0) {
        const ran = await runTask(host.exec, name);
        if (ran.code !== 0) return { ok: false, message: failure('schtasks /Run', ran) };
        return { ok: true, label: name, file, replaced, via: 'task' };
    }
    const refused = failure('schtasks /Create', created);
    const command = taskCommand(file);
    if (command === null) return { ok: false, message: refused };
    const added = await addRunEntry(host.exec, name, command);
    if (added.code !== 0) return { ok: false, message: `${refused}; ${failure('reg add', added)}` };
    host.launch?.(command);
    return { ok: true, label: name, file, replaced, via: 'run-key', note: refused };
};

export const startAgent = (host: ServiceHost, target: AgentTarget): Promise<StartResult> =>
    host.platform === 'win32' ? startWindows(host, target) : startLaunchd(host, target);

export const stopAgent = async (host: ServiceHost, stage: Stage): Promise<void> => {
    if (host.platform === 'win32') {
        const name = taskName(stage);
        const file = taskFile(host.home, stage);
        const profile = profileOfTask(file);
        await endTask(host.exec, name);
        await removeWindows(host, name);
        if (profile !== null) await killEngine(host.exec, profile);
        rmSync(file, { force: true });
        return;
    }
    const label = serviceLabel(stage);
    if (await isLoaded(host.exec, host.uid, label)) await bootout(host.exec, host.uid, label);
    rmSync(plistPath(host.home, stage), { force: true });
};

export const serviceServes = (host: ServiceHost, stage: Stage, profile: string): boolean => {
    if (host.platform === 'win32') return taskServesProfile(taskFile(host.home, stage), profile);
    if (host.platform === 'darwin') return servesProfile(plistPath(host.home, stage), profile);
    return false;
};

export const serviceLoaded = async (host: ServiceHost, stage: Stage): Promise<boolean | null> => {
    if (host.platform === 'darwin') return isLoaded(host.exec, host.uid, serviceLabel(stage));
    if (host.platform !== 'win32') return null;
    const name = taskName(stage);
    const state = await taskState(host.exec, name);
    if (state !== 'missing') return state === 'enabled';
    return hasRunEntry(host.exec, name);
};

export const pauseService = async (host: ServiceHost, stage: Stage, profile: string): Promise<string | null> => {
    if (host.platform !== 'win32') return unloadService(host, serviceLabel(stage));
    const name = taskName(stage);
    if ((await taskState(host.exec, name)) !== 'missing') {
        await enableTask(host.exec, name, false);
        await endTask(host.exec, name);
    }
    await killEngine(host.exec, profile);
    return null;
};

export const resumeService = async (host: ServiceHost, stage: Stage): Promise<{ ok: boolean; message: string }> => {
    if (host.platform !== 'win32') {
        const restarted = await bootstrap(host.exec, host.uid, plistPath(host.home, stage));
        return { ok: restarted.code === 0, message: restarted.stderr.trim() };
    }
    const name = taskName(stage);
    if ((await taskState(host.exec, name)) === 'missing') {
        const command = taskCommand(taskFile(host.home, stage));
        if (command !== null && (await hasRunEntry(host.exec, name))) host.launch?.(command);
        return { ok: true, message: '' };
    }
    const enabled = await enableTask(host.exec, name, true);
    const ran = enabled.code === 0 ? await runTask(host.exec, name) : enabled;
    return { ok: ran.code === 0, message: ran.stderr.trim() || `exit ${ran.code}` };
};

export type WindowsWake = 'kickstarted' | 'waiting' | 'missing' | { failed: string };

export const wakeWindows = async (host: ServiceHost, profile: string): Promise<WindowsWake> => {
    const serving = findTasksForProfile(tasksDir(host.home), profile);
    const file = serving[0];
    if (file === undefined) return 'missing';
    const name = nameOfTaskFile(file);
    const state = await taskState(host.exec, name);
    if (state === 'disabled') return 'waiting';
    if (state === 'enabled') {
        const ran = await runTask(host.exec, name);
        return ran.code === 0 ? 'kickstarted' : { failed: failure('schtasks /Run', ran) };
    }
    const command = taskCommand(file);
    if (command === null || !(await hasRunEntry(host.exec, name))) return 'missing';
    host.launch?.(command);
    return 'kickstarted';
};
