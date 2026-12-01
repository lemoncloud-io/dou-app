import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

import type { CommandContext } from '../cli';
import { defaultConnectEnv, disconnectProfile } from '../connect/claude';
import { stopAgent } from '../service/agent';
import { defaultServiceHost } from '../service/host';
import type { ServiceHost } from '../service/host';

import { plistPath, servesProfile } from '../service/launchd';

const YES = new Set(['y', 'yes']);

export const uninstallCommand = async (
    { io, profile, stage, prompter, connectEnv }: CommandContext,
    host: ServiceHost = defaultServiceHost()
): Promise<number> => {
    if (!prompter) {
        io.err('dou uninstall needs a terminal.');
        return 1;
    }
    const folder = resolve(profile);
    const stopped = host.platform === 'darwin' && servesProfile(plistPath(host.home, stage), folder);
    if (stopped) await stopAgent(host, stage);
    const removed = await disconnectProfile(connectEnv ?? defaultConnectEnv(), folder);
    removed.forEach(registration => io.err(`Removed the ${registration} registration.`));
    const answer = (await prompter.ask(`Delete the profile folder ${folder}? (y/N) `)).trim().toLowerCase();
    const deleted = YES.has(answer);
    if (deleted) rmSync(folder, { recursive: true, force: true });
    io.out(JSON.stringify({ uninstalled: true, stopped, removed, profileDeleted: deleted }));
    return 0;
};
