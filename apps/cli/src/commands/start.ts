import { resolve } from 'node:path';

import type { CommandContext } from '../cli';
import { answeringEngine } from '../engine/control';
import type { EngineRecord } from '../engine/record';
import { clearStopped, startAgent } from '../service/agent';
import { defaultServiceHost, runsInBackground, UNSUPPORTED_PLATFORM } from '../service/host';
import type { ServiceHost } from '../service/host';
import { launchdPid } from '../service/launchd';

const heldBy = ({ pid, startedBy }: EngineRecord): string =>
    startedBy === 'studio'
        ? 'DoU Studio runs its own engine for this profile. Quit DoU Studio and the background service takes over by itself, then open Studio again.'
        : `Another dou (pid ${pid}) serves this profile. The background service takes over by itself once that one stops.`;

export const startCommand = async (
    { io, profile, stage }: CommandContext,
    host: ServiceHost = defaultServiceHost(),
    engine: (dir: string) => Promise<EngineRecord | null> = answeringEngine
): Promise<number> => {
    clearStopped(resolve(profile));
    if (!runsInBackground(host.platform)) {
        io.err(UNSUPPORTED_PLATFORM);
        return 2;
    }
    const result = await startAgent(host, { profile: resolve(profile), stage });
    if (!result.ok) {
        io.err(result.message);
        return 1;
    }
    result.replaced.forEach(file => io.err(`Replaced ${file}, which served the same profile.`));
    if (result.via === 'launchd') {
        const serving = await engine(resolve(profile));
        if (serving && serving.pid !== (await launchdPid(host.exec, host.uid, result.label))) {
            io.err(heldBy(serving));
            io.out(JSON.stringify({ started: false, label: result.label, plist: result.file }));
            return 1;
        }
        if (serving === null) {
            io.err('The background service is loaded but does not answer yet. See logs/cli.log in the profile.');
        }
        const answering = serving === null ? { answering: false } : {};
        io.out(JSON.stringify({ started: true, label: result.label, plist: result.file, ...answering }));
        return 0;
    }
    if (result.note !== undefined) {
        io.err(`${result.note}. DoU starts at sign-in from the Run key instead and is not restarted if it stops.`);
    }
    io.out(JSON.stringify({ started: true, label: result.label, task: result.file, via: result.via }));
    return 0;
};
