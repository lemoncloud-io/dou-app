import { bootNode } from './boot';
import { deviceTokenBox, startPushRegistration } from './connection';
import { runCli } from './cli';
import type { CliIo } from './cli';
import { startMcp } from './mcp/serveMcp';
import { missingServer } from './stage/presets';
import { shellLink } from './mcp/shellLink';
import { PARENT_PIPE_FLAG, watchParentPipe } from './parentPipe';
import { startSidecarPush } from './push/sidecarPush';
import { logFileArgument, writeServicePid } from './serviceLog';
import { isInteractive, ttyPrompter } from './tty/prompt';

export const VERSION = process.env.DOU_BUILD_VERSION || '0.0.0-dev';

export const runMain = (argv: string[], io: CliIo): Promise<number> => {
    if (argv.length === 1 && (argv[0] === '--version' || argv[0] === 'version')) {
        io.out(VERSION);
        return Promise.resolve(0);
    }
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
            onReady: async (booted, profile, env) => {
                const stage = argv.includes('--dev') ? 'dev' : 'prod';
                const stopMcp = await startMcp(
                    profile,
                    VERSION,
                    stage,
                    booted.runtime,
                    missingServer(env, stage),
                    booted.net
                );
                const dropPid = logFileArgument(argv) === undefined ? () => undefined : writeServicePid(profile);
                const tokens = deviceTokenBox();
                let stopRegistration = (): void => undefined;
                try {
                    if (booted.engine) stopRegistration = startPushRegistration(booted.engine, tokens);
                } catch (error) {
                    io.err(
                        `push: the registration did not start (${error instanceof Error ? error.message : 'error'})`
                    );
                }
                let stopPush = (): void => undefined;
                try {
                    stopPush = startSidecarPush({
                        profile,
                        env,
                        call: shellLink(profile),
                        log: io.err,
                        onToken: token => tokens.set(token),
                    });
                } catch (error) {
                    io.err(`push: the start failed, push is off (${error instanceof Error ? error.name : 'error'})`);
                }
                return async () => {
                    stopPush();
                    stopRegistration();
                    await stopMcp();
                    dropPid();
                };
            },
        },
    });
};
