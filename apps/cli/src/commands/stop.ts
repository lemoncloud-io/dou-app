import { resolve } from 'node:path';

import type { CommandContext } from '../cli';
import { stopEngine } from '../engine/control';
import type { StopDeps } from '../engine/control';
import { serviceServes, stopAgent } from '../service/agent';
import { defaultServiceHost, runsInBackground } from '../service/host';
import type { ServiceHost } from '../service/host';

export const stopCommand = async (
    { io, stage, profile }: CommandContext,
    host: ServiceHost = defaultServiceHost(),
    deps: Partial<StopDeps> = {}
): Promise<number> => {
    const dir = resolve(profile);
    const outcome = await stopEngine(dir, {
        serves: runsInBackground(host.platform) && serviceServes(host, stage, dir),
        stopService: () => stopAgent(host, stage),
        ...deps,
    });
    if (!outcome.ok) {
        io.err(outcome.message);
        return 1;
    }
    io.out(JSON.stringify({ stopped: true, service: outcome.service, engine: outcome.engine }));
    io.err(
        outcome.service
            ? 'DoU is stopped and stays stopped until you run dou start; Claude will not start it.'
            : 'DoU is stopped for this profile and Claude will not start it. Start it again with the hub tool profile_start, or by opening the profile in DoU Studio.'
    );
    return 0;
};
