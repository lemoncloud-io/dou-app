import { bootNode } from './boot';
import { runCli } from './cli';
import type { CliIo } from './cli';
import { startMcp } from './mcp/serveMcp';
import { shellLink } from './mcp/shellLink';
import { PARENT_PIPE_FLAG, watchParentPipe } from './parentPipe';
import { startSidecarPush } from './push/sidecarPush';
import { isInteractive, ttyPrompter } from './tty/prompt';

const VERSION = '0.0.1';

export const runMain = (argv: string[], io: CliIo): Promise<number> => {
    const controller = new AbortController();
    process.once('SIGINT', () => controller.abort());
    process.once('SIGTERM', () => controller.abort());
    if (argv.includes(PARENT_PIPE_FLAG)) watchParentPipe(process.stdin, () => controller.abort());
    return runCli(argv, {
        boot: bootNode,
        io,
        prompter: () => (isInteractive() ? ttyPrompter() : undefined),
        signal: controller.signal,
        hooks: {
            onReady: async (_booted, profile, env) => {
                const stopMcp = await startMcp(profile, VERSION);
                let stopPush = (): void => undefined;
                try {
                    stopPush = startSidecarPush({ profile, env, call: shellLink(profile), log: io.err });
                } catch (error) {
                    io.err(`push: the start failed, push is off (${error instanceof Error ? error.name : 'error'})`);
                }
                return async () => {
                    stopPush();
                    await stopMcp();
                };
            },
        },
    });
};
