import type { CommandContext } from '../cli';
import { stopAgent } from '../service/agent';
import { defaultServiceHost, MACOS_ONLY } from '../service/host';
import type { ServiceHost } from '../service/host';

export const stopCommand = async (
    { io, stage }: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    if (host.platform !== 'darwin') {
        io.err(MACOS_ONLY);
        return 2;
    }
    await stopAgent(host, stage);
    io.out(JSON.stringify({ stopped: true }));
    return 0;
};
