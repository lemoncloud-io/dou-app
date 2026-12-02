import type { CommandContext } from '../cli';
import { markStopped, stopAgent } from '../service/agent';
import { defaultServiceHost, MACOS_ONLY } from '../service/host';
import type { ServiceHost } from '../service/host';

export const stopCommand = async (
    { io, stage, profile }: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    if (host.platform !== 'darwin') {
        io.err(MACOS_ONLY);
        return 2;
    }
    await stopAgent(host, stage);
    markStopped(profile);
    io.out(JSON.stringify({ stopped: true }));
    io.err('DoU is stopped and stays stopped until you run dou start; Claude will not start it.');
    return 0;
};
