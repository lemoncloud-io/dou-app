import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { awsProfileOwner, ownGrantOf, ownKeyRunner } from './ownKeys';
import type { OwnKeySource } from './ownKeys';

const KEY = {
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'secret',
    sessionToken: 'token',
    expiresAt: 1_800_000_000_000,
};

describe('own key runner', () => {
    let dir: string;
    let grants: Record<string, string>;
    const source = (): OwnKeySource => ({
        profileDir: '/p/one',
        dev: false,
        keys: { get: jest.fn(async () => KEY) },
        grantOf: async cloudId => grants[cloudId],
    });
    const line = (profile: string, dev = false) => [
        'dou',
        'aws-credential',
        '--cloud',
        '1000001',
        '--grant',
        'g1',
        '--profile',
        profile,
        ...(dev ? ['--dev'] : []),
    ];

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-own-keys-'));
        grants = { '1000001': 'g1' };
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('answers its own profile line in process, whatever the agent tier', async () => {
        const fallback = jest.fn();
        const own = source();
        const result = await ownKeyRunner(own, fallback)(line('/p/one'), { env: {}, timeoutMs: 1 });
        expect(fallback).not.toHaveBeenCalled();
        expect(result.code).toBe(0);
        expect(JSON.parse(result.stdout)).toEqual({
            Version: 1,
            AccessKeyId: 'AKIDEXAMPLE',
            SecretAccessKey: 'secret',
            SessionToken: 'token',
            Expiration: new Date(KEY.expiresAt).toISOString(),
        });
    });

    it('sends any other command to the real process and refuses a grant the profile does not hold', async () => {
        const fallback = jest.fn(async () => ({ code: 0, stdout: '{}', timedOut: false }));
        const run = ownKeyRunner(source(), fallback);
        await run(line('/p/two'), { env: {}, timeoutMs: 1 });
        await run(line('/p/one', true), { env: {}, timeoutMs: 1 });
        await run(['aws', 'configure', 'export-credentials'], { env: {}, timeoutMs: 1 });
        expect(fallback).toHaveBeenCalledTimes(3);
        grants = { '1000001': 'g2' };
        await expect(run(line('/p/one'), { env: {}, timeoutMs: 1 })).resolves.toMatchObject({ code: 1 });
        expect(ownGrantOf(['dou', 'aws-credential', '--cloud', '1'], { profileDir: '/p/one', dev: false })).toBeNull();
    });

    it('tells its own AWS profile from another one', async () => {
        writeFileSync(
            join(dir, 'config'),
            [
                '[profile mine]',
                "credential_process = dou aws-credential --cloud 1000001 --grant g1 --profile '/p/one'",
                '[profile theirs]',
                'credential_process = dou aws-credential --cloud 1000001 --grant g1 --profile /p/two',
                '[profile keys]',
                'region = ap-northeast-2',
            ].join('\n')
        );
        const env = { AWS_CONFIG_FILE: join(dir, 'config') };
        const own = { profileDir: '/p/one', dev: false };
        await expect(awsProfileOwner('mine', own, env)).resolves.toBe('own');
        await expect(awsProfileOwner('theirs', own, env)).resolves.toBe('other');
        await expect(awsProfileOwner('keys', own, env)).resolves.toBe('other');
        await expect(awsProfileOwner('nope', own, env)).resolves.toBe('missing');
    });
});
