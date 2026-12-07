import { resolve } from 'node:path';

import type { CommandContext } from '../cli';
import { clearStopped, startAgent } from '../service/agent';
import { defaultServiceHost, runsInBackground, UNSUPPORTED_PLATFORM } from '../service/host';
import type { ServiceHost } from '../service/host';

export const startCommand = async (
    { io, profile, stage }: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    if (!runsInBackground(host.platform)) {
        io.err(UNSUPPORTED_PLATFORM);
        return 2;
    }
    clearStopped(resolve(profile));
    const result = await startAgent(host, { profile: resolve(profile), stage });
    if (!result.ok) {
        io.err(result.message);
        return 1;
    }
    result.replaced.forEach(file => io.err(`Replaced ${file}, which served the same profile.`));
    if (result.via === 'launchd') {
        io.out(JSON.stringify({ started: true, label: result.label, plist: result.file }));
        return 0;
    }
    if (result.note !== undefined) {
        io.err(`${result.note}. DoU starts at sign-in from the Run key instead and is not restarted if it stops.`);
    }
    io.out(JSON.stringify({ started: true, label: result.label, task: result.file, via: result.via }));
    return 0;
};
