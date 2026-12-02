import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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
    stableProgram,
} from './launchd';

export interface AgentTarget {
    profile: string;
    stage: Stage;
}

export type StartResult =
    | { ok: true; label: string; plist: string; replaced: string[] }
    | { ok: false; message: string };

export const logFileFor = (profile: string): string => join(profile, 'logs', 'cli.log');

export const stoppedMarker = (profile: string): string => join(profile, 'stopped');

export const isStopped = (profile: string): boolean => existsSync(stoppedMarker(profile));

export const markStopped = (profile: string): void => {
    mkdirSync(profile, { recursive: true });
    writeFileSync(stoppedMarker(profile), `${new Date().toISOString()}\n`, { mode: 0o600 });
};

export const clearStopped = (profile: string): void => rmSync(stoppedMarker(profile), { force: true });

export const startAgent = async (host: ServiceHost, { profile, stage }: AgentTarget): Promise<StartResult> => {
    let program: string[];
    try {
        program = stableProgram(host.execPath, host.argv1);
    } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    mkdirSync(join(profile, 'logs'), { recursive: true });
    const label = serviceLabel(stage);
    const plist = plistPath(host.home, stage);
    const dir = launchAgentsDir(host.home);
    mkdirSync(dir, { recursive: true });
    const replaced = findPlistsForProfile(dir, profile).filter(file => file !== plist);
    writeFileSync(plist, renderPlist({ label, program, profile, stage, logFile: logFileFor(profile) }), {
        mode: 0o644,
    });
    chmodSync(plist, 0o644);
    for (const other of replaced) {
        await bootout(host.exec, host.uid, labelOfPlist(other));
        rmSync(other, { force: true });
    }
    if (await isLoaded(host.exec, host.uid, label)) await bootout(host.exec, host.uid, label);
    const result = await bootstrap(host.exec, host.uid, plist);
    if (result.code !== 0) {
        return { ok: false, message: `launchctl bootstrap failed: ${result.stderr.trim() || `exit ${result.code}`}` };
    }
    return { ok: true, label, plist, replaced };
};

export const stopAgent = async (host: ServiceHost, stage: Stage): Promise<void> => {
    const label = serviceLabel(stage);
    if (await isLoaded(host.exec, host.uid, label)) await bootout(host.exec, host.uid, label);
    rmSync(plistPath(host.home, stage), { force: true });
};
