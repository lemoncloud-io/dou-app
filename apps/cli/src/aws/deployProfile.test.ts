import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadProfileCredentials } from '../deploy/awsProfile';
import type { RunProcess } from '../deploy/awsProfile';
import { createGrantProfileWriter } from './awsConfig';
import { SEAL_VECTOR } from './testing/sealVector';

let home: string;

beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'dou-deploy-profile-'));
});

afterEach(() => {
    rmSync(home, { recursive: true, force: true });
});

const answer = (expiration: string) =>
    JSON.stringify({
        Version: 1,
        AccessKeyId: SEAL_VECTOR.plain.accessKeyId,
        SecretAccessKey: SEAL_VECTOR.plain.secretAccessKey,
        SessionToken: SEAL_VECTOR.plain.sessionToken,
        Expiration: expiration,
    });

describe('the deploy reads the profile cloud_grant_use writes', () => {
    it.each([
        ['a plain install', ['/usr/local/bin/dou'], '/home/me/.dou/prod', false],
        ['paths with spaces and dev', ['/Applications/DoU Studio.app/Contents/MacOS/dou'], '/Users/a b/.dou/dev', true],
        ['node and a script', ['/opt/node/bin/node', '/opt/dou/main.mjs'], '/home/me/.dou/prod', false],
        ['shell characters', ['/opt/dou $x/bin/dou'], "/home/me/it's/`p`;q", false],
    ])('runs the aws-credential command for %s and takes its keys', async (_name, program, profileDir, dev) => {
        const name = await createGrantProfileWriter({ program, profileDir, dev }, home).write({
            cloudId: '1000001',
            grantId: 'g7k2m9qx4btc',
            region: 'ap-northeast-2',
        });
        expect(name).toBe(dev ? 'dou-dev-1000001' : 'dou-prod-1000001');
        const runs: string[][] = [];
        const runProcess: RunProcess = async argv => {
            runs.push(argv);
            return { code: 0, stdout: answer('2027-01-15T08:00:00.000Z'), timedOut: false };
        };
        const loaded = await loadProfileCredentials(name, {
            env: {},
            home,
            runProcess,
            now: () => Date.parse('2027-01-15T07:00:00.000Z'),
        });
        expect(runs).toEqual([
            [
                ...program,
                'aws-credential',
                '--cloud',
                '1000001',
                '--grant',
                'g7k2m9qx4btc',
                '--profile',
                profileDir,
                ...(dev ? ['--dev'] : []),
            ],
        ]);
        expect(loaded).toEqual({
            profile: name,
            region: 'ap-northeast-2',
            expiresAt: '2027-01-15T08:00:00.000Z',
            ...SEAL_VECTOR.plain,
        });
    });
});
