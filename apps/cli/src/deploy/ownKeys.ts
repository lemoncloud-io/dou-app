import { readFile } from 'node:fs/promises';

import { awsConfigPath, parseAwsConfig, runCredentialProcess, splitCommand } from './awsProfile';
import type { RunProcess } from './awsProfile';

export interface OwnKeySource {
    profileDir: string;
    dev: boolean;
    keys: {
        get(
            cloudId: string,
            grantId: string
        ): Promise<{ accessKeyId: string; secretAccessKey: string; sessionToken: string; expiresAt: number }>;
    };
    grantOf(cloudId: string): Promise<string | undefined>;
}

const flagValue = (words: readonly string[], flag: string): string | undefined => {
    const at = words.indexOf(flag);
    return at < 0 ? undefined : words[at + 1];
};

export const ownGrantOf = (
    words: readonly string[],
    { profileDir, dev }: Pick<OwnKeySource, 'profileDir' | 'dev'>
): { cloudId: string; grantId: string } | null => {
    const cloudId = flagValue(words, '--cloud');
    const grantId = flagValue(words, '--grant');
    if (!words.includes('aws-credential') || !cloudId || !grantId) return null;
    if (flagValue(words, '--profile') !== profileDir || words.includes('--dev') !== dev) return null;
    return { cloudId, grantId };
};

const FAILED = { code: 1, stdout: '', timedOut: false };

export const ownKeyRunner =
    (source: OwnKeySource, fallback: RunProcess = runCredentialProcess): RunProcess =>
    async (argv, options) => {
        const own = ownGrantOf(argv, source);
        if (!own) return fallback(argv, options);
        if ((await source.grantOf(own.cloudId).catch(() => undefined)) !== own.grantId) return FAILED;
        const key = await source.keys.get(own.cloudId, own.grantId).catch(() => null);
        if (!key) return FAILED;
        return {
            code: 0,
            timedOut: false,
            stdout: JSON.stringify({
                Version: 1,
                AccessKeyId: key.accessKeyId,
                SecretAccessKey: key.secretAccessKey,
                SessionToken: key.sessionToken,
                Expiration: new Date(key.expiresAt).toISOString(),
            }),
        };
    };

export type ProfileOwner = 'own' | 'other' | 'missing';

export const awsProfileOwner = async (
    profile: string,
    source: Pick<OwnKeySource, 'profileDir' | 'dev'>,
    env: Record<string, string | undefined>,
    home?: string
): Promise<ProfileOwner> => {
    const config = parseAwsConfig(await readFile(awsConfigPath(env, home), 'utf8').catch(() => ''));
    const section = config.get(profile);
    if (!section) return 'missing';
    const line = section.get('credential_process');
    if (!line) return 'other';
    try {
        return ownGrantOf(splitCommand(line), source) ? 'own' : 'other';
    } catch {
        return 'other';
    }
};
