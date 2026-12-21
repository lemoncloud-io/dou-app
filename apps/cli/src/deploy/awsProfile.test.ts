import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DeployError, HIDDEN, hideKeys } from './errors';
import {
    STDERR_LINE_CHARS,
    loadProfileCredentials,
    parseAwsConfig,
    runCredentialProcess,
    splitCommand,
    stderrLine,
} from './awsProfile';
import type { RunProcess } from './awsProfile';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret', SessionToken: 'token' };

describe('parseAwsConfig', () => {
    it('reads the default and named profiles and skips nested and commented lines', () => {
        const config = parseAwsConfig(
            [
                '# a comment',
                '[default]',
                'region = us-east-1',
                '[profile dou-1000001]',
                'credential_process = dou aws-credential --cloud 1000001',
                'region=ap-northeast-2',
                's3 =',
                '  max_concurrent_requests = 5',
                '[sso-session corp]',
                'sso_region = us-east-1',
            ].join('\n')
        );
        expect(config.get('default')?.get('region')).toBe('us-east-1');
        expect(config.get('dou-1000001')?.get('credential_process')).toBe('dou aws-credential --cloud 1000001');
        expect(config.get('dou-1000001')?.get('region')).toBe('ap-northeast-2');
        expect(config.get('dou-1000001')?.has('max_concurrent_requests')).toBe(false);
        expect(config.has('corp')).toBe(false);
    });
});

describe('splitCommand', () => {
    it('splits on spaces and keeps quoted words whole', () => {
        expect(splitCommand(`"/Applications/DoU Studio.app/dou" aws-credential --cloud '10 01'`)).toEqual([
            '/Applications/DoU Studio.app/dou',
            'aws-credential',
            '--cloud',
            '10 01',
        ]);
        expect(splitCommand('a\\ b "c\\"d"')).toEqual(['a b', 'c"d']);
        expect(() => splitCommand('"open')).toThrow('unclosed quote');
    });
});

describe('loadProfileCredentials', () => {
    let dir: string;
    const config = (text: string): Record<string, string> => {
        writeFileSync(join(dir, 'config'), text);
        return { AWS_CONFIG_FILE: join(dir, 'config') };
    };
    const answer =
        (stdout: unknown, code = 0): RunProcess =>
        async () => ({ code, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), timedOut: false });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-aws-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('runs the credential_process of the profile and returns its keys and region', async () => {
        const env = config(
            '[profile dou-1000001]\ncredential_process = dou aws-credential --cloud 1000001\nregion = ap-northeast-2\n'
        );
        const runProcess = jest.fn(answer({ ...KEYS, Expiration: '2999-01-01T00:00:00Z' }));
        await expect(loadProfileCredentials('dou-1000001', { env, runProcess })).resolves.toEqual({
            profile: 'dou-1000001',
            accessKeyId: 'AKIAEXAMPLE',
            secretAccessKey: 'secret',
            sessionToken: 'token',
            region: 'ap-northeast-2',
            expiresAt: '2999-01-01T00:00:00Z',
        });
        expect(runProcess.mock.calls[0]?.[0]).toEqual(['dou', 'aws-credential', '--cloud', '1000001']);
    });

    it('refuses a profile with static keys and never reads the environment keys', async () => {
        const env = {
            ...config('[profile static]\naws_access_key_id = AKIAEXAMPLE\n'),
            AWS_ACCESS_KEY_ID: 'AKIAENV',
            AWS_SECRET_ACCESS_KEY: 'env-secret',
        };
        await expect(loadProfileCredentials('static', { env, runProcess: answer(KEYS) })).rejects.toMatchObject({
            reason: 'not-a-grant-profile',
            stage: 'credentials',
        });
    });

    it('names each failure of the profile or its process', async () => {
        const env = config('[profile p1]\ncredential_process = x\n');
        await expect(loadProfileCredentials('missing', { env })).rejects.toMatchObject({ reason: 'no-profile' });
        await expect(loadProfileCredentials('p1', { env, runProcess: answer('', 1) })).rejects.toMatchObject({
            reason: 'credential-process-failed',
        });
        await expect(loadProfileCredentials('p1', { env, runProcess: answer({ Version: 2 }) })).rejects.toMatchObject({
            reason: 'credential-process-failed',
        });
        await expect(
            loadProfileCredentials('p1', {
                env,
                runProcess: answer({ ...KEYS, Expiration: '2020-01-01T00:00:00Z' }),
            })
        ).rejects.toMatchObject({ reason: 'credentials-expired' });
        await expect(
            loadProfileCredentials('p1', { env, runProcess: answer({ ...KEYS, Expiration: 'soon' }) })
        ).rejects.toMatchObject({ reason: 'credential-process-failed' });
        const bad = await loadProfileCredentials('../x', { env }).catch((e: unknown) => e);
        expect(bad).toBeInstanceOf(DeployError);
        expect((bad as DeployError).code).toBe(2);
    });

    it('runs a real process without a shell and reads its stdout', async () => {
        const result = await runCredentialProcess(
            [process.execPath, '-e', `process.stdout.write(${JSON.stringify(JSON.stringify(KEYS))})`],
            {
                env: process.env,
                timeoutMs: 10_000,
            }
        );
        expect(result.code).toBe(0);
        expect(JSON.parse(result.stdout)).toEqual(KEYS);
        const slow = await runCredentialProcess([process.execPath, '-e', 'setTimeout(() => {}, 10000)'], {
            env: process.env,
            timeoutMs: 100,
        });
        expect(slow.timedOut).toBe(true);
    });

    describe('a failing credential_process', () => {
        const REVOKED = 'the access key was revoked by the cloud owner. Ask the owner for a new one.';
        const FAKE_ID = 'ASIA' + 'Q'.repeat(12) + '7EXA';
        const FAKE_SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYzz9EXAMPLE1';

        const failingProfile = (stderr: string): Record<string, string> => {
            const script = join(dir, 'fake credential.js');
            writeFileSync(script, `process.stderr.write(${JSON.stringify(stderr)}); process.exit(1);`);
            writeFileSync(
                join(dir, 'config'),
                `[profile dou-dev-1000001]\ncredential_process = "${process.execPath}" "${script}"\n`
            );
            return { ...process.env, AWS_CONFIG_FILE: join(dir, 'config') } as Record<string, string>;
        };

        const failure = async (env: Record<string, string>): Promise<DeployError> => {
            const error = await loadProfileCredentials('dou-dev-1000001', { env }).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(DeployError);
            return error as DeployError;
        };

        it('shows the line the profile command wrote to stderr', async () => {
            const error = await failure(failingProfile(`${REVOKED}\n`));
            expect(error).toMatchObject({ code: 1, stage: 'credentials', reason: 'credential-process-failed' });
            expect(error.message).toContain(`ended with code 1: ${REVOKED}`);
        });

        it('hides key-shaped strings in that line', async () => {
            const error = await failure(failingProfile(`key ${FAKE_ID} secret ${FAKE_SECRET} was revoked\n`));
            expect(error.message).not.toContain(FAKE_ID);
            expect(error.message).not.toContain(FAKE_SECRET);
            expect(error.message).toContain(`key ${HIDDEN} secret ${HIDDEN} was revoked`);
        });

        it('says only the code when the command wrote nothing to stderr', async () => {
            const error = await failure(failingProfile(''));
            expect(error.message).toContain('ended with code 1.\n');
        });
    });
});

describe('stderrLine', () => {
    it('keeps the last non-empty line on one line, cut to the limit', () => {
        expect(stderrLine('warming up\n  the key   was\trevoked \n\n')).toBe('the key was revoked');
        expect(stderrLine('x'.repeat(STDERR_LINE_CHARS + 50))).toHaveLength(STDERR_LINE_CHARS);
        expect(stderrLine(' \n')).toBeUndefined();
        expect(stderrLine(undefined)).toBeUndefined();
    });
});

describe('hideKeys', () => {
    it('hides access key ids and long mixed runs but keeps paths, ids and words', () => {
        const id = 'AKIA' + 'ABCDEFGH23456789';
        expect(hideKeys(`id ${id} end`)).toBe(`id ${HIDDEN} end`);
        expect(hideKeys('token IQoJb3JpZ2luX2VjEJr8DmFwLW5vcnRoZWFzdC0yIkYwRAIgR9 end')).toBe(`token ${HIDDEN} end`);
        const kept = [
            'DoU is not running for /Users/someone/Library/Application/Support/DoU/prod1. Run: dou start',
            'grant_not_in_profile: dou-dev-1000001 names another key',
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        ];
        for (const line of kept) expect(hideKeys(line)).toBe(line);
    });
});
