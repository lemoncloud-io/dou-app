import './quietWarnings';
import './keepAliveOnRejection';
import { awsCredentialArgs } from './commands/awsCredentialArgs';

const io = {
    out: (line: string) => process.stdout.write(`${line}\n`),
    err: (line: string) => process.stderr.write(`${line}\n`),
};

const argv = process.argv.slice(2);
const awsCredential = awsCredentialArgs(argv);

const run = awsCredential
    ? import('./commands/awsCredential').then(({ awsCredentialCommand }) =>
          awsCredentialCommand({ io, ...awsCredential })
      )
    : import('./routeCommand').then(({ routeCommand }) => routeCommand(argv, io));

run.catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
}).then(code => process.exit(code));
