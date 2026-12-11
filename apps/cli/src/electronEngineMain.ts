import './quietWarnings';
import './keepAliveOnRejection';
import { runElectronEngine } from './electronEngine';
import type { ParentPortLike } from './electronEngine';

const EXIT_DRAIN_MS = 500;

const port = (process as unknown as { parentPort?: ParentPortLike }).parentPort;
const [stage, profile, ...mcpProgram] = process.argv.slice(2);

const run =
    port && (stage === 'dev' || stage === 'prod') && profile
        ? runElectronEngine({
              port,
              stage,
              profile,
              ...(mcpProgram.length > 0 ? { mcpProgram } : {}),
              io: {
                  out: line => process.stdout.write(`${line}\n`),
                  err: line => process.stderr.write(`${line}\n`),
              },
          })
        : Promise.resolve(2);

run.catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
}).then(code => {
    setTimeout(() => process.exit(code), EXIT_DRAIN_MS);
});
