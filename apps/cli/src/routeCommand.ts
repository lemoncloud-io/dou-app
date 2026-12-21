import type { CliIo } from './cli';
import { enginesArgs } from './commands/enginesArgs';
import { mcpArgs, mcpPipe } from './commands/mcp';
import { profileArgs } from './commands/profileArgs';
import { defaultServiceHost } from './service/host';
import { appendOutputTo, logFileArgument } from './serviceLog';

export const routeCommand = (argv: string[], io: CliIo): Promise<number> => {
    const pipe = mcpArgs(argv);
    const profile = pipe ? null : profileArgs(argv);
    const engines = pipe || profile ? null : enginesArgs(argv);
    const logFile = pipe ? undefined : logFileArgument(argv);
    if (logFile !== undefined) appendOutputTo(logFile);

    if (profile) {
        return import('./commands/profile').then(({ runProfile }) =>
            runProfile({ io, host: defaultServiceHost(), ...profile })
        );
    }
    if (engines) {
        return import('./commands/engines').then(({ runEngines }) =>
            runEngines({ io, host: defaultServiceHost(), ...engines })
        );
    }
    if (pipe?.hub) {
        return import('./hub/run').then(({ runHub }) =>
            runHub({ io, host: defaultServiceHost(), input: process.stdin, output: process.stdout, ...pipe })
        );
    }
    if (pipe) return mcpPipe({ io, host: defaultServiceHost(), input: process.stdin, output: process.stdout, ...pipe });
    return import('./runMain').then(({ runMain }) => runMain(argv, io));
};
