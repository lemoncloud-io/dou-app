import { resolve } from 'node:path';

import type { CommandContext } from '../cli';
import { clearStopped, startAgent } from '../service/agent';
import { defaultServiceHost, MACOS_ONLY } from '../service/host';
import type { ServiceHost } from '../service/host';

export const startCommand = async (
    { io, profile, stage }: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    if (host.platform !== 'darwin') {
        io.err(MACOS_ONLY);
        return 2;
    }
    clearStopped(resolve(profile));
    const result = await startAgent(host, { profile: resolve(profile), stage });
    if (!result.ok) {
        io.err(result.message);
        return 1;
    }
    result.replaced.forEach(file => io.err(`Replaced ${file}, which served the same profile.`));
    io.out(JSON.stringify({ started: true, label: result.label, plist: result.plist }));
    return 0;
};
