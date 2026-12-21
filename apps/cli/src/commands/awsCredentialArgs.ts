import { parseArgs } from 'node:util';

import { resolveProfile } from '../profile';
import type { Stage } from '../stage/presets';

export interface AwsCredentialArgs {
    profile: string;
    cloudId: string | undefined;
    grantId: string | undefined;
}

export const awsCredentialArgs = (argv: string[]): AwsCredentialArgs | null => {
    if (!argv.includes('aws-credential')) return null;
    let parsed: ReturnType<typeof parseOnly>;
    try {
        parsed = parseOnly(argv);
    } catch {
        return null;
    }
    const { positionals, values } = parsed;
    if (positionals.length !== 1 || positionals[0] !== 'aws-credential' || values.profile === '') return null;
    const stage: Stage = values.dev ? 'dev' : 'prod';
    return { profile: resolveProfile(values.profile, stage), cloudId: values.cloud, grantId: values.grant };
};

const parseOnly = (argv: string[]) =>
    parseArgs({
        args: argv,
        allowPositionals: true,
        options: {
            dev: { type: 'boolean' },
            profile: { type: 'string' },
            cloud: { type: 'string' },
            grant: { type: 'string' },
        },
    });
