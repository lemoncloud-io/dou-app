import type { CommandContext } from '../cli';
import { listSites } from '../sites';

export const sitesCommand = async ({ io, signal }: CommandContext): Promise<number> => {
    io.out(JSON.stringify(await listSites(signal)));
    return 0;
};
