import type { CommandContext } from '../cli';
import { listClouds } from '../clouds';

export const cloudsCommand = async ({ io }: CommandContext): Promise<number> => {
    io.out(JSON.stringify(await listClouds()));
    return 0;
};
