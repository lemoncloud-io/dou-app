import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';
import type { Settings, ToolDef } from '@chatic/agent-tools';

import { agentDeploySwitch } from '../deploy/agentDeploy';
import { createDeployHistory } from '../deploy/history';
import type { DeployHistory } from '../deploy/history';
import { FAKE_ACCOUNT, fakeAws } from '../testing/fakeAws';
import { deployMethods, deployTools as makeTools } from './deployTools';
import type { DeployToolOptions } from './deployTools';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' };
const KEYS_HELD = {
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'secret',
    sessionToken: 'token',
    expiresAt: 4_102_444_800_000,
};

const tool = (tools: ToolDef[], name: string): ToolDef => {
    const found = tools.find(t => t.name === name);
    if (!found) throw new Error(`no tool ${name}`);
    return found;
};

describe('deploy tools', () => {
    let dir: string;
    let siteDir: string;
    let tier: Settings['tier'];
    let history: DeployHistory;
    let agentOn: boolean;
    const getSettings = (): Settings => ({ tier }) as Settings;
    const agentDeploy = { on: () => agentOn };
    const deployTools = (options: Partial<DeployToolOptions> = {}): ToolDef[] =>
        makeTools({ getSettings, history, agentDeploy, ...options });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-deploy-tools-'));
        siteDir = join(dir, 'dist');
        mkdirSync(siteDir);
        writeFileSync(join(siteDir, 'index.html'), '<html>hi</html>');
        writeFileSync(join(dir, 'config'), '[profile dou-1]\ncredential_process = dou aws-credential\n');
        tier = 'write';
        agentOn = true;
        history = createDeployHistory({ dir: join(dir, 'profile') });
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('marks pack read-only and deploy as a public write', () => {
        const tools = deployTools();
        expect(tool(tools, 'mini_app_pack').annotations?.readOnlyHint).toBe(true);
        expect(tool(tools, 'mini_app_deploy').annotations).toEqual({
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        });
    });

    it('deploys with the profile it is given', async () => {
        const aws = fakeAws({ siteDir });
        const tools = deployTools({
            deps: () => ({
                env: { AWS_CONFIG_FILE: join(dir, 'config') },
                fetch: aws.fetch,
                runProcess: async () => ({ code: 0, stdout: JSON.stringify(KEYS), timedOut: false }),
                waitMs: 2_000,
                pollMs: 5,
            }),
        });
        await expect(
            tool(tools, 'mini_app_deploy').handler({
                folder: siteDir,
                project: 'hello-app',
                awsProfile: 'dou-1',
                stage: 'dev',
            })
        ).resolves.toMatchObject({ status: 'completed', profile: 'dou-1' });
    });

    it('turns a deploy stop into a tool error with its reason', async () => {
        const tools = deployTools({ deps: () => ({ env: { AWS_CONFIG_FILE: join(dir, 'config') } }) });
        const error = await tool(tools, 'mini_app_deploy')
            .handler({ folder: siteDir, project: 'hello-app', awsProfile: 'missing', stage: 'dev' })
            .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(AgentToolError);
        expect((error as AgentToolError).code).toBe('no_profile');
        await expect(tool(tools, 'mini_app_pack').handler({ folder: join(dir, 'nope') })).rejects.toMatchObject({
            code: 'bad_input',
        });
    });

    it('needs awsProfile and checks the tier', async () => {
        const tools = deployTools();
        await expect(
            tool(tools, 'mini_app_deploy').handler({ folder: siteDir, project: 'hello-app' })
        ).rejects.toMatchObject({
            code: 'bad_params',
        });
        await expect(
            tool(tools, 'mini_app_deploy').handler({ folder: siteDir, project: 'x', awsProfile: 'p', replace: 'yes' })
        ).rejects.toMatchObject({ code: 'bad_params' });
        await expect(
            tool(tools, 'mini_app_deploy').handler({ folder: siteDir, project: 'hello-app', awsProfile: 'p' })
        ).rejects.toMatchObject({ code: 'bad_params', message: expect.stringContaining('stage is required') });
        await expect(tool(tools, 'mini_app_pack').handler({ folder: 'dist' })).rejects.toMatchObject({
            code: 'bad_params',
        });
        await expect(
            tool(tools, 'mini_app_deploy').handler({ folder: 'dist', project: 'hello-app', awsProfile: 'p' })
        ).rejects.toMatchObject({ code: 'bad_params' });
        tier = 'read';
        await expect(tool(tools, 'mini_app_pack').handler({ folder: siteDir })).resolves.toMatchObject({ files: 1 });
        await expect(
            tool(tools, 'mini_app_deploy').handler({ folder: siteDir, project: 'hello-app', awsProfile: 'p' })
        ).rejects.toMatchObject({ code: 'tier_read_only' });
        await expect(tool(tools, 'mini_app_deploys').handler({})).resolves.toEqual({ runs: [] });
        tier = 'off';
        await expect(tool(tools, 'mini_app_pack').handler({ folder: siteDir })).rejects.toMatchObject({
            code: 'tier_off',
        });
    });

    const fakeDeps = (aws: ReturnType<typeof fakeAws>) => () => ({
        env: { AWS_CONFIG_FILE: join(dir, 'config') },
        fetch: aws.fetch,
        runProcess: async () => ({ code: 0, stdout: JSON.stringify(KEYS), timedOut: false }),
        waitMs: 2_000,
        pollMs: 5,
    });

    it('refuses an agent deploy until the person turns it on, and records the agent run', async () => {
        agentOn = false;
        const aws = fakeAws({ siteDir });
        const tools = deployTools({ deps: fakeDeps(aws) });
        const args = { folder: siteDir, project: 'hello-app', awsProfile: 'dou-1', stage: 'dev' };
        await expect(tool(tools, 'mini_app_deploy').handler(args)).rejects.toMatchObject({ code: 'deploy_off' });
        expect(aws.calls).toEqual([]);
        expect(history.list()).toEqual([]);

        agentOn = true;
        const deployed = (await tool(tools, 'mini_app_deploy').handler(args)) as { runId: string };
        expect(deployed).toMatchObject({ status: 'completed' });
        await expect(tool(tools, 'mini_app_deploy_status').handler({ id: deployed.runId })).resolves.toMatchObject({
            by: 'agent',
            state: 'completed',
            receiptSummary: { status: 'completed' },
        });
    });

    it('lets the person deploy with the agent switch off: pack, deploy, status and history', async () => {
        agentOn = false;
        const aws = fakeAws({ siteDir });
        const methods = deployMethods({
            history,
            agentDeploy: agentDeploySwitch(join(dir, 'profile')),
            deps: fakeDeps(aws),
        });
        const packed = await methods['dou/mini-app/pack']({ folder: siteDir });
        expect(packed).toMatchObject({ files: 1 });

        const args = { folder: siteDir, project: 'hello-app', awsProfile: 'dou-1', stage: 'dev' };
        const { run } = (await methods['dou/mini-app/deploy'](args)) as { run: { id: string; state: string } };
        expect(run.state).toBe('running');
        await expect(methods['dou/mini-app/deploy'](args)).rejects.toMatchObject({ code: 'busy' });

        let status: Record<string, unknown> = {};
        for (let i = 0; i < 400 && status['state'] !== 'completed'; i += 1) {
            status = (await methods['dou/mini-app/deploy/status']({ id: run.id })) as Record<string, unknown>;
            if (status['state'] === 'running') await new Promise(done => setTimeout(done, 10));
            else break;
        }
        expect(status).toMatchObject({
            id: run.id,
            by: 'person',
            state: 'completed',
            step: 'upload',
            project: 'hello-app',
            stage: 'dev',
            profile: 'dou-1',
            url: expect.stringContaining('/hello-app/dev/'),
            receiptSummary: { status: 'completed', url: expect.stringContaining('/hello-app/dev/') },
        });
        expect(JSON.stringify(status)).not.toContain(FAKE_ACCOUNT);
        expect(JSON.stringify(status)).not.toContain(KEYS.SecretAccessKey);

        const listed = (await methods['dou/mini-app/deploys']({})) as { runs: { id: string }[] };
        expect(listed.runs.map(r => r.id)).toEqual([run.id]);
        await history.saved();
        const again = createDeployHistory({ dir: join(dir, 'profile') });
        expect(again.get(run.id)).toMatchObject({ state: 'completed', by: 'person' });
        await expect(tool(deployTools({ history: again }), 'mini_app_deploys').handler({})).resolves.toMatchObject({
            runs: [{ id: run.id }],
        });
    });

    it('keeps the agent switch per profile, off by default, and only boolean', async () => {
        const methods = deployMethods({ history, agentDeploy: agentDeploySwitch(join(dir, 'profile')) });
        const other = deployMethods({ history, agentDeploy: agentDeploySwitch(join(dir, 'other')) });
        await expect(methods['dou/mini-app/agent-deploy']({})).resolves.toEqual({ on: false });
        await expect(methods['dou/mini-app/agent-deploy']({ on: true })).resolves.toEqual({ on: true });
        await expect(methods['dou/mini-app/agent-deploy']({})).resolves.toEqual({ on: true });
        await expect(other['dou/mini-app/agent-deploy']({})).resolves.toEqual({ on: false });
        await expect(methods['dou/mini-app/agent-deploy']({ on: 'yes' })).rejects.toMatchObject({ code: 'bad_params' });
    });

    it('answers no_deploy when there is no run', async () => {
        await expect(tool(deployTools(), 'mini_app_deploy_status').handler({})).rejects.toMatchObject({
            code: 'no_deploy',
        });
        await expect(tool(deployTools(), 'mini_app_deploys').handler({ limit: 0 })).rejects.toMatchObject({
            code: 'bad_params',
        });
    });

    it('lets an agent deploy only with an AWS profile of this DoU profile, and not twice at once', async () => {
        writeFileSync(
            join(dir, 'config'),
            [
                '[profile mine]',
                'credential_process = dou aws-credential --cloud 1000001 --grant g1 --profile /p/one',
                '[profile theirs]',
                'credential_process = dou aws-credential --cloud 1000001 --grant g1 --profile /p/two',
            ].join('\n')
        );
        const aws = fakeAws({ siteDir });
        const own = {
            profileDir: '/p/one',
            dev: false,
            keys: { get: async () => ({ ...KEYS_HELD }) },
            grantOf: async () => 'g1',
        };
        const refuse = jest.fn(async () => ({ code: 1, stdout: '', timedOut: false }));
        const tools = deployTools({ own, deps: () => ({ ...fakeDeps(aws)(), runProcess: refuse }) });
        const args = { folder: siteDir, project: 'hello-app', stage: 'dev' };
        await expect(tool(tools, 'mini_app_deploy').handler({ ...args, awsProfile: 'theirs' })).rejects.toMatchObject({
            code: 'not_this_profile',
        });
        expect(history.list()).toEqual([]);
        const deployed = (await tool(tools, 'mini_app_deploy').handler({ ...args, awsProfile: 'mine' })) as {
            runId: string;
        };
        expect(deployed).toMatchObject({ status: 'completed' });
        expect(refuse).not.toHaveBeenCalled();
        expect(history.get(deployed.runId)).toMatchObject({ state: 'completed', by: 'agent' });
    });

    it('lets the person deploy with agent access off, the key coming from this profile in process', async () => {
        tier = 'off';
        agentOn = false;
        writeFileSync(
            join(dir, 'config'),
            '[profile mine]\ncredential_process = dou aws-credential --cloud 1000001 --grant g1 --profile /p/one\n'
        );
        const aws = fakeAws({ siteDir });
        const own = {
            profileDir: '/p/one',
            dev: false,
            keys: { get: async () => ({ ...KEYS_HELD }) },
            grantOf: async () => 'g1',
        };
        const outside = jest.fn(async () => ({ code: 1, stdout: '', timedOut: false }));
        const methods = deployMethods({
            history,
            agentDeploy: agentDeploySwitch(join(dir, 'profile')),
            own,
            deps: () => ({ ...fakeDeps(aws)(), runProcess: outside }),
        });
        const { run } = (await methods['dou/mini-app/deploy']({
            folder: siteDir,
            project: 'hello-app',
            awsProfile: 'mine',
            stage: 'dev',
        })) as { run: { id: string } };
        await expect(history.saved()).resolves.toBeUndefined();
        let status: Record<string, unknown> = {};
        for (let i = 0; i < 400; i += 1) {
            status = (await methods['dou/mini-app/deploy/status']({ id: run.id })) as Record<string, unknown>;
            if (status['state'] !== 'running') break;
            await new Promise(done => setTimeout(done, 10));
        }
        expect(status).toMatchObject({ state: 'completed', by: 'person' });
        expect(outside).not.toHaveBeenCalled();
    });

    it('finds the receipt of a run the engine left running', async () => {
        const left = createDeployHistory({ dir: join(dir, 'profile') });
        const run = left.start('person', { folder: siteDir, project: 'hello-app' });
        await left.saved();
        const runDir = join(dir, '.dou-deploy', 'run-20991231-000000');
        mkdirSync(runDir, { recursive: true });
        writeFileSync(
            join(runDir, 'receipt.json'),
            JSON.stringify({ status: 'unknown', startedAt: run.startedAt, project: 'hello-app', steps: [] })
        );
        const after = createDeployHistory({ dir: join(dir, 'profile') });
        await expect(
            tool(deployTools({ history: after }), 'mini_app_deploy_status').handler({})
        ).resolves.toMatchObject({
            state: 'unknown',
            reason: 'engine-stopped',
            receipt: join(runDir, 'receipt.json'),
            receiptSummary: { status: 'unknown' },
        });
    });
});
