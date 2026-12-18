import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FAKE_BUCKET, FAKE_DOMAIN, fakeAws } from '../testing/fakeAws';
import type { RunProcess } from './awsProfile';
import { deployMiniApp, packMiniApp } from './deploy';
import type { DeployDeps } from './deploy';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret', SessionToken: 'token' };

describe('deployMiniApp', () => {
    let dir: string;
    let siteDir: string;
    let env: Record<string, string>;
    const runProcess: RunProcess = async () => ({ code: 0, stdout: JSON.stringify(KEYS), timedOut: false });
    const deps = (fetch: DeployDeps['fetch']): DeployDeps => ({
        env,
        runProcess,
        ...(fetch ? { fetch } : {}),
        waitMs: 2_000,
        pollMs: 5,
        budgetMs: 20_000,
    });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-deploy-'));
        siteDir = join(dir, 'hello', 'dist');
        mkdirSync(join(siteDir, 'assets'), { recursive: true });
        writeFileSync(join(siteDir, 'index.html'), '<html><script src="/assets/app.js"></script></html>');
        writeFileSync(join(siteDir, 'assets', 'app.js'), 'console.log("hi")');
        writeFileSync(
            join(dir, 'config'),
            '[profile dou-1000001]\ncredential_process = dou aws-credential --cloud 1000001\n'
        );
        env = { AWS_CONFIG_FILE: join(dir, 'config') };
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('uploads through the installer, waits for the address and writes a completed receipt', async () => {
        const aws = fakeAws({ siteDir });
        const result = await deployMiniApp(
            { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' },
            deps(aws.fetch)
        );
        expect(result).toMatchObject({
            status: 'completed',
            url: `https://${FAKE_DOMAIN}/hello-app/dev/ap-northeast-2/`,
            deployId: 'round-1',
            project: 'hello-app',
            stage: 'dev',
            region: 'ap-northeast-2',
            profile: 'dou-1000001',
            files: 2,
        });
        expect(aws.tools()).toEqual([
            'lemon.deploy.resolve-names@1',
            'lemon.deploy.resolve-names@1',
            'lemon.deploy.begin@1',
            'aws.s3.sync-archive@1',
            'aws.s3.put-object@1',
            'aws.cloudfront.create-invalidation@1',
            'lemon.deploy.end@1',
        ]);
        expect(aws.calls.filter(c => !c.url.startsWith(`https://${FAKE_DOMAIN}/`)).every(c => c.signed)).toBe(true);
        expect(aws.calls.filter(c => c.url.startsWith(`https://${FAKE_DOMAIN}/`)).every(c => !c.signed)).toBe(true);
        const receipt = JSON.parse(readFileSync(result.receipt, 'utf8'));
        expect(receipt).toMatchObject({
            status: 'completed',
            project: 'hello-app',
            target: 'dist',
            profile: 'dou-1000001',
            site: { bucket: FAKE_BUCKET, folder: 'hello-app/dev/ap-northeast-2' },
        });
        expect(JSON.stringify(receipt)).not.toContain('secret');
        expect(readdirSync(join(dir, 'hello', '.dou-deploy'))).toHaveLength(1);
        const sync = aws.calls.find(c => c.url.includes('/aws.s3.sync-archive@1?deployId=round-1'));
        expect(JSON.parse(sync?.body ?? '{}')).toMatchObject({
            prefix: 'hello-app/dev/ap-northeast-2/',
            keepExtra: true,
        });
    });

    it('stops before begin when another deploy left a page at the address, and replaces it when asked', async () => {
        const aws = fakeAws({ siteDir, taken: true });
        const input = { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' };
        await expect(deployMiniApp(input, deps(aws.fetch))).rejects.toMatchObject({ code: 2, reason: 'name-taken' });
        expect(aws.tools()).not.toContain('lemon.deploy.begin@1');
        await expect(deployMiniApp({ ...input, replace: true }, deps(aws.fetch))).resolves.toMatchObject({
            status: 'completed',
        });
    });

    it('closes the round as aborted when the installer refuses to write to the site', async () => {
        const aws = fakeAws({
            siteDir,
            toolAnswer: tool =>
                tool === 'aws.s3.sync-archive@1'
                    ? {
                          http: 200,
                          body: {
                              status: 'failed',
                              verified: false,
                              error: { message: '403 FORBIDDEN - not managed' },
                          },
                      }
                    : undefined,
        });
        await expect(
            deployMiniApp(
                { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' },
                deps(aws.fetch)
            )
        ).rejects.toMatchObject({ code: 1, reason: 'site-refused' });
        const end = aws.calls.filter(c => c.url.endsWith('lemon.deploy.end@1')).map(c => JSON.parse(c.body ?? '{}'));
        expect(end).toEqual([{ deployId: 'round-1', status: 'aborted' }]);
    });

    it('checks every input before reading keys or calling AWS', async () => {
        const fetch = jest.fn();
        const run = jest.fn(runProcess);
        const quiet: DeployDeps = { env, runProcess: run, fetch };
        await expect(deployMiniApp({ folder: siteDir, profile: 'dou-1000001' }, quiet)).rejects.toMatchObject({
            code: 2,
            reason: 'project-required',
            message: expect.stringContaining('suggested: hello'),
        });
        await expect(
            deployMiniApp({ folder: siteDir, project: 'Hello', profile: 'dou-1000001' }, quiet)
        ).rejects.toMatchObject({
            reason: 'bad-project',
        });
        await expect(deployMiniApp({ folder: siteDir, project: 'hello-app' }, quiet)).rejects.toMatchObject({
            reason: 'profile-required',
        });
        await expect(
            deployMiniApp({ folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'qa' }, quiet)
        ).rejects.toMatchObject({ reason: 'bad-input' });
        expect(fetch).not.toHaveBeenCalled();
        expect(run).not.toHaveBeenCalled();
    });

    it('stops with forbidden when the key may not list the installers', async () => {
        const aws = fakeAws({ siteDir });
        const fetch: DeployDeps['fetch'] = (url, init) =>
            url.startsWith('https://apigateway.')
                ? Promise.resolve(new Response('', { status: 403 }))
                : aws.fetch(url, init);
        await expect(
            deployMiniApp({ folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' }, deps(fetch))
        ).rejects.toMatchObject({ code: 1, stage: 'find', reason: 'forbidden' });
    });

    it('stops when the account has more than one installer', async () => {
        const aws = fakeAws({ siteDir, installers: ['dev-eureka-deploy-api', 'prod-eureka-deploy-api'] });
        await expect(
            deployMiniApp(
                { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' },
                deps(aws.fetch)
            )
        ).rejects.toMatchObject({ reason: 'many-installers' });
    });
});

describe('packMiniApp', () => {
    it('answers the sizes and the request limit without credentials', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dou-pack-only-'));
        try {
            writeFileSync(join(dir, 'index.html'), '<html></html>');
            await expect(packMiniApp(dir)).resolves.toMatchObject({ files: 1, requestLimitBytes: 4_000_000 });
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
