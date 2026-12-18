import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fakeAws } from '../testing/fakeAws';
import { miniAppCommand } from './miniApp';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' };

describe('dou mini-app', () => {
    let dir: string;
    let siteDir: string;
    let out: string[];
    let err: string[];
    const io = { out: (line: string) => out.push(line), err: (line: string) => err.push(line) };

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-mini-app-'));
        siteDir = join(dir, 'dist');
        mkdirSync(siteDir);
        writeFileSync(join(siteDir, 'index.html'), '<html>hi</html>');
        writeFileSync(join(dir, 'config'), '[profile dou-1]\ncredential_process = dou aws-credential\n');
        out = [];
        err = [];
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('packs a folder and prints its sizes', async () => {
        expect(await miniAppCommand(['pack', siteDir], { io, deps: { env: {} } })).toBe(0);
        expect(JSON.parse(out[0] ?? '{}')).toMatchObject({ files: 1, requestLimitBytes: 4_000_000 });
    });

    it('deploys and prints the result as one JSON line', async () => {
        const aws = fakeAws({ siteDir });
        const code = await miniAppCommand(
            ['deploy', siteDir, '--project', 'hello-app', '--aws-profile', 'dou-1', '--stage', 'dev'],
            {
                io,
                deps: {
                    env: { AWS_CONFIG_FILE: join(dir, 'config') },
                    fetch: aws.fetch,
                    runProcess: async () => ({ code: 0, stdout: JSON.stringify(KEYS), timedOut: false }),
                    waitMs: 2_000,
                    pollMs: 5,
                },
            }
        );
        expect(err).toEqual([]);
        expect(code).toBe(0);
        expect(JSON.parse(out[0] ?? '{}')).toMatchObject({ status: 'completed', project: 'hello-app' });
    });

    it('ends 2 with the stage and reason on the last line for a wrong input', async () => {
        expect(await miniAppCommand(['deploy', siteDir, '--aws-profile', 'dou-1'], { io, deps: { env: {} } })).toBe(2);
        expect(err.join('\n')).toMatch(/failed: input project-required$/);
    });

    it('rejects unknown actions, extra words and deploy options on pack', async () => {
        expect(await miniAppCommand(['publish', siteDir], { io, deps: { env: {} } })).toBe(2);
        expect(await miniAppCommand(['pack', siteDir, 'more'], { io, deps: { env: {} } })).toBe(2);
        expect(await miniAppCommand(['pack', siteDir, '--project', 'x'], { io, deps: { env: {} } })).toBe(2);
        expect(await miniAppCommand(['deploy', '--nope'], { io, deps: { env: {} } })).toBe(2);
        expect(await miniAppCommand(['--help'], { io, deps: { env: {} } })).toBe(0);
        expect(out).toEqual([]);
    });
});
