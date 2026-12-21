import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { APP_ROUTE_DENIED, FAKE_API_ID, FAKE_BUCKET, FAKE_DOMAIN, fakeAws } from '../testing/fakeAws';
import { SITE_TOOLS } from './aws';
import type { RunProcess } from './awsProfile';
import { deployMiniApp, packMiniApp } from './deploy';
import type { DeployDeps } from './deploy';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret', SessionToken: 'token' };

describe('installer app route', () => {
    it('calls no tool the installer refuses on an app route', () => {
        for (const tool of SITE_TOOLS) expect(APP_ROUTE_DENIED.some(re => re.test(tool))).toBe(false);
    });

    it('refuses a cloud key on the operator address', async () => {
        const aws = fakeAws({ siteDir: tmpdir() });
        const res = await aws.fetch(
            `https://${FAKE_API_ID}.execute-api.ap-northeast-2.amazonaws.com/dev/tools/lemon.deploy.resolve-names%401`,
            { method: 'POST', body: JSON.stringify({ project: 'hello-app' }) }
        );
        expect(res.status).toBe(403);
        expect(await res.text()).toContain('a cloud key must call POST /tools/{app}/{tool}');
    });

    it('refuses another app, a component and a key outside the app', async () => {
        const aws = fakeAws({ siteDir: tmpdir() });
        const call = (app: string, tool: string, input: object) =>
            aws.fetch(
                `https://${FAKE_API_ID}.execute-api.ap-northeast-2.amazonaws.com/dev/tools/${app}/${encodeURIComponent(tool)}`,
                {
                    method: 'POST',
                    body: JSON.stringify(input),
                }
            );
        expect((await call('other', 'lemon.deploy.begin@1', { project: 'hello-app' })).status).toBe(403);
        expect((await call('hello-app', 'lemon.deploy.begin@1', { project: 'hello-app', component: 'x' })).status).toBe(
            400
        );
        expect((await call('hello-app', 'aws.s3.put-object@1', { key: 'other/index.html' })).status).toBe(403);
        expect((await call('hello-app', 'aws.cloudfront.ensure-distribution@1', {})).status).toBe(403);
    });
});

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
        const toolCalls = aws.calls.filter(c => c.method === 'POST' && c.url.includes('.execute-api.'));
        expect(toolCalls.length).toBe(7);
        for (const c of toolCalls) {
            expect(new URL(c.url).pathname).toMatch(/^\/dev\/tools\/hello-app\/[a-z0-9.-]+%40\d+$/);
        }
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
        const sync = aws.calls.find(c => c.url.includes('/hello-app/aws.s3.sync-archive%401?deployId=round-1'));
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
        const end = aws.calls
            .filter(c => c.url.endsWith('/hello-app/lemon.deploy.end%401'))
            .map(c => JSON.parse(c.body ?? '{}'));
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

    it('stops over the request limit before reading keys or calling AWS', async () => {
        const fetch = jest.fn();
        const run = jest.fn(runProcess);
        writeFileSync(join(siteDir, 'index.html'), `<html>${'x'.repeat(4_000_001)}</html>`);
        await expect(
            deployMiniApp(
                { folder: siteDir, project: 'hello-app', profile: 'dou-1000001' },
                { env, runProcess: run, fetch }
            )
        ).rejects.toMatchObject({ code: 2, reason: 'request-too-large' });
        expect(fetch).not.toHaveBeenCalled();
        expect(run).not.toHaveBeenCalled();
    });

    it('writes the receipt readable by its owner only', async () => {
        const aws = fakeAws({ siteDir });
        const result = await deployMiniApp(
            { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' },
            deps(aws.fetch)
        );
        if (process.platform !== 'win32') expect(statSync(result.receipt).mode & 0o777).toBe(0o600);
    });

    it('resumes a run whose outcome was unknown without opening a new round', async () => {
        const aws = fakeAws({ siteDir });
        const input = { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' };
        const silent: DeployDeps['fetch'] = (url, init) =>
            url.startsWith(`https://${FAKE_DOMAIN}/`) && aws.tools().includes('lemon.deploy.begin@1')
                ? Promise.reject(new Error('offline'))
                : aws.fetch(url, init);
        const first = await deployMiniApp(input, { ...deps(silent), waitMs: 20 }).catch((e: unknown) => e);
        expect(first).toMatchObject({ code: 3, reason: 'unknown-outcome' });
        const runs = readdirSync(join(dir, 'hello', '.dou-deploy'));
        expect(runs).toHaveLength(1);
        const receipt = join(dir, 'hello', '.dou-deploy', runs[0] ?? '', 'receipt.json');
        expect(JSON.parse(readFileSync(receipt, 'utf8'))).toMatchObject({ status: 'unknown', deployId: 'round-1' });

        const before = aws.tools().length;
        await expect(deployMiniApp({ ...input, resume: receipt }, deps(aws.fetch))).resolves.toMatchObject({
            status: 'completed',
            deployId: 'round-1',
            receipt,
        });
        const resumed = aws.tools().slice(before);
        expect(resumed).not.toContain('lemon.deploy.begin@1');
        expect(resumed).toContain('lemon.deploy.end@1');
        expect(readdirSync(join(dir, 'hello', '.dou-deploy'))).toHaveLength(1);
    });

    it('resumes only a receipt of its own receipts folder, region and account', async () => {
        const aws = fakeAws({ siteDir });
        const input = { folder: siteDir, project: 'hello-app', profile: 'dou-1000001', stage: 'dev' };
        const outside = join(dir, 'receipt.json');
        writeFileSync(outside, JSON.stringify({ status: 'unknown', project: 'hello-app', stage: 'dev' }));
        await expect(deployMiniApp({ ...input, resume: outside }, deps(aws.fetch))).rejects.toMatchObject({
            code: 2,
            reason: 'bad-input',
            message: expect.stringContaining('is not under'),
        });
        const run = join(dir, 'hello', '.dou-deploy', 'run-1');
        mkdirSync(run, { recursive: true });
        const done = await deployMiniApp(input, deps(aws.fetch));
        const prior = JSON.parse(readFileSync(done.receipt, 'utf8'));
        const other = join(run, 'receipt.json');
        writeFileSync(other, JSON.stringify({ ...prior, status: 'unknown', region: 'us-west-2' }));
        await expect(deployMiniApp({ ...input, resume: other }, deps(aws.fetch))).rejects.toMatchObject({
            code: 2,
            reason: 'bad-input',
            message: expect.stringContaining('another project, stage, region, account or build'),
        });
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
