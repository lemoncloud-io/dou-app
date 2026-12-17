import { parseArgs } from 'node:util';

import type { CliIo } from '../cli';
import { deployMiniApp, packMiniApp } from '../deploy/deploy';
import type { DeployDeps } from '../deploy/deploy';
import { DeployError, unexpected } from '../deploy/errors';
import type { DeployStage } from '../deploy/errors';

export const MINI_APP_USAGE =
    'usage: dou mini-app pack <site folder> | dou mini-app deploy <site folder> --project <name> --aws-profile <profile> [--stage dev|prod] [--region <region>] [--replace] [--resume <receipt.json>]';

export interface MiniAppCommandOptions {
    io: CliIo;
    deps: DeployDeps;
}

const report = (io: CliIo, error: unknown, stage: DeployStage): number => {
    const err = error instanceof DeployError ? error : unexpected(stage);
    io.err(`${err.message}\nfailed: ${err.stage} ${err.reason}`);
    return err.code;
};

export const miniAppCommand = async (argv: string[], { io, deps }: MiniAppCommandOptions): Promise<number> => {
    let parsed;
    try {
        parsed = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                project: { type: 'string' },
                'aws-profile': { type: 'string' },
                stage: { type: 'string' },
                region: { type: 'string' },
                resume: { type: 'string' },
                replace: { type: 'boolean' },
                help: { type: 'boolean', short: 'h' },
            },
        });
    } catch (error) {
        io.err(`${error instanceof Error ? error.message : String(error)}\n${MINI_APP_USAGE}`);
        return 2;
    }
    const { values, positionals } = parsed;
    const [action, folder, ...extra] = positionals;
    if (values.help) {
        io.err(MINI_APP_USAGE);
        return 0;
    }
    if ((action !== 'pack' && action !== 'deploy') || extra.length) {
        io.err(MINI_APP_USAGE);
        return 2;
    }
    if (action === 'pack') {
        const deployOnly = ['project', 'aws-profile', 'stage', 'region', 'resume', 'replace'].filter(
            key => values[key as keyof typeof values] !== undefined
        );
        if (deployOnly.length) {
            io.err(`pack takes only the site folder\n${MINI_APP_USAGE}`);
            return 2;
        }
        try {
            io.out(JSON.stringify(await packMiniApp(folder)));
            return 0;
        } catch (error) {
            return report(io, error, 'pack');
        }
    }
    try {
        const result = await deployMiniApp(
            {
                ...(folder !== undefined ? { folder } : {}),
                ...(values.project !== undefined ? { project: values.project } : {}),
                ...(values['aws-profile'] !== undefined ? { profile: values['aws-profile'] } : {}),
                ...(values.stage !== undefined ? { stage: values.stage } : {}),
                ...(values.region !== undefined ? { region: values.region } : {}),
                ...(values.resume !== undefined ? { resume: values.resume } : {}),
                ...(values.replace ? { replace: true } : {}),
            },
            deps
        );
        io.out(JSON.stringify(result));
        return 0;
    } catch (error) {
        return report(io, error, 'input');
    }
};
