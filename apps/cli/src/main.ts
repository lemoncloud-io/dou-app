import './quietWarnings';
import './keepAliveOnRejection';
import { enginesArgs } from './commands/enginesArgs';
import { mcpArgs, mcpPipe } from './commands/mcp';
import { profileArgs } from './commands/profileArgs';
import { defaultServiceHost } from './service/host';
import { appendOutputTo, logFileArgument } from './serviceLog';

const io = {
    out: (line: string) => process.stdout.write(`${line}\n`),
    err: (line: string) => process.stderr.write(`${line}\n`),
};

const argv = process.argv.slice(2);
const pipe = mcpArgs(argv);
const profile = pipe ? null : profileArgs(argv);
const engines = pipe || profile ? null : enginesArgs(argv);
const logFile = pipe ? undefined : logFileArgument(argv);
if (logFile !== undefined) appendOutputTo(logFile);

const run = profile
    ? import('./commands/profile').then(({ runProfile }) => runProfile({ io, host: defaultServiceHost(), ...profile }))
    : engines
      ? import('./commands/engines').then(({ runEngines }) =>
            runEngines({ io, host: defaultServiceHost(), ...engines })
        )
      : pipe?.hub
        ? import('./hub/run').then(({ runHub }) =>
              runHub({ io, host: defaultServiceHost(), input: process.stdin, output: process.stdout, ...pipe })
          )
        : pipe
          ? mcpPipe({ io, host: defaultServiceHost(), input: process.stdin, output: process.stdout, ...pipe })
          : import('./runMain').then(({ runMain }) => runMain(argv, io));

run.catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
}).then(code => process.exit(code));
