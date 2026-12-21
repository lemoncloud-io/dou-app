import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';
import type { Settings, ToolDef } from '@chatic/agent-tools';

import { fakeAws } from '../testing/fakeAws';
import { deployTools } from './deployTools';

const KEYS = { Version: 1, AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' };

const tool = (tools: ToolDef[], name: string): ToolDef => {
    const found = tools.find(t => t.name === name);
    if (!found) throw new Error(`no tool ${name}`);
    return found;
};

describe('deploy tools', () => {
    let dir: string;
    let siteDir: string;
    let tier: Settings['tier'];
    const getSettings = (): Settings => ({ tier }) as Settings;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-deploy-tools-'));
        siteDir = join(dir, 'dist');
        mkdirSync(siteDir);
        writeFileSync(join(siteDir, 'index.html'), '<html>hi</html>');
        writeFileSync(join(dir, 'config'), '[profile dou-1]\ncredential_process = dou aws-credential\n');
        tier = 'write';
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('marks pack read-only and deploy as a public write', () => {
        const tools = deployTools({ getSettings });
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
            getSettings,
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
        const tools = deployTools({ getSettings, deps: () => ({ env: { AWS_CONFIG_FILE: join(dir, 'config') } }) });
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
        const tools = deployTools({ getSettings });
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
        tier = 'off';
        await expect(tool(tools, 'mini_app_pack').handler({ folder: siteDir })).rejects.toMatchObject({
            code: 'tier_off',
        });
    });
});
