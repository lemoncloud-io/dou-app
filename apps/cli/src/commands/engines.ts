import type { CliIo } from '../cli';
import { listEngines } from '../engine/control';
import type { EngineProbe } from '../engine/control';
import { rootsFor } from '../profile/folders';
import { serviceServes } from '../service/agent';
import type { ServiceHost } from '../service/host';
import type { EnginesArgs } from './enginesArgs';

export const runEngines = async (
    { io, host, stage, json }: EnginesArgs & { io: CliIo; host: ServiceHost },
    probe?: EngineProbe
): Promise<number> => {
    const entries = await listEngines(rootsFor(host.home, stage), dir => serviceServes(host, stage, dir), probe);
    if (json) {
        io.out(JSON.stringify({ engines: entries }));
        return 0;
    }
    if (entries.length === 0) io.out(`No ${stage} profiles in ${rootsFor(host.home, stage).root}.`);
    for (const entry of entries) {
        const state = entry.running ? 'running' : entry.stopped ? 'stopped' : 'not running';
        const owner = entry.engine ? `, pid ${entry.engine.pid}, started by ${entry.engine.startedBy}` : '';
        const service = entry.service ? ', background service' : '';
        io.out(`${entry.folder}: ${state}${owner}${service}`);
    }
    return 0;
};
