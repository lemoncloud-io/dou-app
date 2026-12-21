import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AgentToolError, defaultSettings } from '@chatic/agent-tools';
import type { Settings, ToolDef } from '@chatic/agent-tools';

import { createGrantProfileWriter } from '../aws/awsConfig';
import { createGrantKeys } from '../aws/grantKeys';
import { SEAL_VECTOR, fakeGrantRelay, httpError } from '../aws/testing/sealVector';
import { AWS_CREDENTIAL_METHOD } from '../aws/awsConfig';
import {
    CLOUD_GRANT_ASK_TOOLS,
    CLOUD_GRANT_READ_TOOLS,
    NOT_IN_PROFILE_MESSAGE,
    cloudGrantMethods,
    cloudGrantStudioMethods,
    cloudGrantTools,
    receiveThrough,
} from './cloudGrantTools';
import type { GrantCloudRepository } from './cloudGrantTools';
import { createMcpHandler } from './server';

const NOW = 1_800_000_000_000;
const SECRETS = Object.values(SEAL_VECTOR.plain);

const grant = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    kind: 'session',
    status: 'active',
    expiresAt: NOW + 7 * 86_400_000,
    ...extra,
});

let home: string;

beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'dou-grant-tools-'));
});

afterEach(() => {
    rmSync(home, { recursive: true, force: true });
});

const setup = (
    tier: Settings['tier'] = 'write',
    grants: Record<string, ReturnType<typeof grant>[] | Error> = { '1000001': [grant('g1')] }
) => {
    const relay = fakeGrantRelay({ now: () => NOW, apps: [{ app: 'my-shop', perms: ['read', 'edit'] }] });
    const catalog = jest.fn(async (_params?: Record<string, unknown>) => ({
        list: [{ id: 'default', name: 'relay' }, ...Object.keys(grants).map(id => ({ id, name: `cloud ${id}` }))],
    }));
    const listed: { cloudId: string; opts: unknown }[] = [];
    const repository: GrantCloudRepository = {
        fetchCloudCatalog: catalog,
        async fetchCloudGrants(cloudId, opts) {
            listed.push({ cloudId, opts });
            const value = grants[cloudId] ?? [];
            if (value instanceof Error) throw value;
            return { policy$: { enabled: true }, list: value };
        },
        receiveCloudGrantKey: relay.receive,
    };
    const keys = createGrantKeys({ receive: relay.receive, now: () => NOW });
    const profiles = createGrantProfileWriter({ program: ['dou'], profileDir: '/p', dev: false }, home);
    const settings: Settings = { ...defaultSettings(), tier };
    const tools = new Map<string, ToolDef>(
        cloudGrantTools({ getSettings: () => settings, cloud: () => repository, keys, profiles }).map(tool => [
            tool.name,
            tool,
        ])
    );
    const run = (name: string, params: unknown = {}) => {
        const tool = tools.get(name);
        if (!tool) throw new Error(`no tool ${name}`);
        return tool.handler(params);
    };
    const studio = cloudGrantStudioMethods({ getSettings: () => settings, cloud: () => repository, keys, profiles });
    return { run, relay, catalog, listed, keys, tools, studio };
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
    try {
        await promise;
    } catch (error) {
        if (error instanceof AgentToolError) return error.code;
        throw error;
    }
    throw new Error('expected a tool error');
};

const configText = () => readFileSync(join(home, '.aws', 'config'), 'utf8');

describe('cloud grant tools', () => {
    it('names one read tool and one ask tool', () => {
        const { tools } = setup();
        expect([...tools.keys()].sort()).toEqual([...CLOUD_GRANT_READ_TOOLS, ...CLOUD_GRANT_ASK_TOOLS].sort());
        expect(tools.get('cloud_grants_list')?.annotations).toMatchObject({ readOnlyHint: true });
        expect(tools.get('cloud_grant_use')?.annotations).toEqual({
            readOnlyHint: false,
            destructiveHint: false,
            openWorldHint: true,
        });
    });

    it.each([
        ['off', 'cloud_grants_list', 'tier_off'],
        ['off', 'cloud_grant_use', 'tier_off'],
        ['read', 'cloud_grant_use', 'tier_read_only'],
    ] as const)('refuses at tier %s: %s → %s', async (tier, tool, code) => {
        const { run, relay, catalog } = setup(tier);
        expect(await codeOf(run(tool, { cloudId: '1000001' }))).toBe(code);
        expect(catalog).not.toHaveBeenCalled();
        expect(relay.calls).toHaveLength(0);
    });

    it('lists my grants per joined cloud, apps and canCreateApps as received, without the relay cloud', async () => {
        const { run, catalog, listed } = setup('read', {
            '1000001': [
                grant('g1', {
                    name: 'frontend-deploy',
                    usedAt: NOW,
                    canCreateApps: true,
                    apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
                    userId: 'u-other',
                    profile: 'self-deploy',
                }),
            ],
            '1000002': [grant('g2', { expiresAt: undefined, status: 'revoked' })],
            '1000003': httpError(403, 'not member of cloud'),
        });
        const result = await run('cloud_grants_list');
        expect(catalog).toHaveBeenCalledWith({ limit: -1, joined: 1 });
        expect(listed.map(call => call.opts)).toEqual([{ mine: true }, { mine: true }, { mine: true }]);
        expect(result).toEqual({
            clouds: [
                {
                    cloudId: '1000001',
                    name: 'cloud 1000001',
                    enabled: true,
                    grants: [
                        {
                            id: 'g1',
                            name: 'frontend-deploy',
                            kind: 'session',
                            status: 'active',
                            expiresAt: new Date(NOW + 7 * 86_400_000).toISOString(),
                            usedAt: new Date(NOW).toISOString(),
                            canCreateApps: true,
                            apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
                        },
                    ],
                },
                {
                    cloudId: '1000002',
                    name: 'cloud 1000002',
                    enabled: true,
                    grants: [
                        {
                            id: 'g2',
                            name: null,
                            kind: 'session',
                            status: 'revoked',
                            expiresAt: null,
                            usedAt: null,
                            canCreateApps: false,
                            apps: [],
                        },
                    ],
                },
                { cloudId: '1000003', name: 'cloud 1000003', error: 'http_403' },
            ],
            hint: "Ask the cloud's owner in the DoU app for an access key if there is none.",
        });
        expect(JSON.stringify(result)).not.toContain('u-other');
    });

    it('lists one cloud without the catalog when cloudId is given', async () => {
        const { run, catalog, listed } = setup('read');
        await run('cloud_grants_list', { cloudId: '1000001' });
        expect(catalog).not.toHaveBeenCalled();
        expect(listed.map(call => call.cloudId)).toEqual(['1000001']);
    });

    it('answers no_grant when no grant of mine is active', async () => {
        const { run, relay } = setup('write', { '1000001': [grant('g1', { status: 'expired' })] });
        expect(await codeOf(run('cloud_grant_use', { cloudId: '1000001' }))).toBe('no_grant');
        expect(relay.calls).toHaveLength(0);
    });

    it('answers choose_grant with only the ids and names when several are active', async () => {
        const { run, relay } = setup('write', {
            '1000001': [grant('g1', { name: 'a', userId: 'u-x' }), grant('g2')],
        });
        let message = '';
        try {
            await run('cloud_grant_use', { cloudId: '1000001' });
        } catch (error) {
            expect(error).toMatchObject({ code: 'choose_grant' });
            message = (error as Error).message;
        }
        expect(message).toContain('[{"id":"g1","name":"a"},{"id":"g2","name":null}]');
        expect(message).not.toContain('u-x');
        expect(relay.calls).toHaveLength(0);
    });

    it('receives the key, writes the profile and answers without any key value', async () => {
        const { run, relay } = setup();
        const result = await run('cloud_grant_use', { cloudId: '1000001' });
        expect(result).toEqual({
            profile: 'dou-prod-1000001',
            region: 'ap-northeast-2',
            expiresAt: new Date(NOW + 3600_000).toISOString(),
            refresh: 'auto',
            shell: 'AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and AWS_SESSION_TOKEN in the shell override this profile. Unset them, then run AWS commands with AWS_PROFILE=dou-prod-1000001.',
            canCreateApps: false,
            apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
        });
        expect(relay.calls.map(call => call.grantId)).toEqual(['g1']);
        const written = configText();
        expect(written).toContain('credential_process = dou aws-credential --cloud 1000001 --grant g1 --profile /p');
        for (const secret of SECRETS) {
            expect(JSON.stringify(result)).not.toContain(secret);
            expect(written).not.toContain(secret);
        }
    });

    it('uses the grantId it is given without listing', async () => {
        const { run, listed } = setup();
        await run('cloud_grant_use', { cloudId: '1000001', grantId: 'g9' });
        expect(listed).toHaveLength(0);
        expect(configText()).toContain('--grant g9');
    });

    it('stops at profile_conflict before asking for a key', async () => {
        mkdirSync(join(home, '.aws'));
        writeFileSync(join(home, '.aws', 'config'), '[profile dou-prod-1000001]\nregion = us-east-1\n');
        const { run, relay } = setup();
        expect(await codeOf(run('cloud_grant_use', { cloudId: '1000001', grantId: 'g1' }))).toBe('profile_conflict');
        expect(relay.calls).toHaveLength(0);
    });

    it('turns relay refusals into tool errors that carry no server body', async () => {
        const { run, relay } = setup();
        relay.fail(httpError(403, 'grant revoked'));
        expect(await codeOf(run('cloud_grant_use', { cloudId: '1000001', grantId: 'g1' }))).toBe('grant_ended');
    });

    it('refuses ids that are not DoU ids', async () => {
        const { run } = setup();
        expect(await codeOf(run('cloud_grant_use', { cloudId: '../etc' }))).toBe('bad_params');
        expect(await codeOf(run('cloud_grant_use', { cloudId: '1000001', grantId: 7 }))).toBe('bad_params');
    });
});

describe('dou/aws-credential', () => {
    const handlerFor = (fail?: Error, tier: Settings['tier'] = 'read') => {
        const relay = fakeGrantRelay({ now: () => NOW });
        if (fail) relay.fail(fail);
        const keys = createGrantKeys({ receive: relay.receive, now: () => NOW });
        const profiles = { grantOf: async (cloudId: string) => (cloudId === '1000001' ? 'g1' : undefined) };
        return createMcpHandler({
            tools: [],
            name: 'dou',
            version: '0',
            methods: cloudGrantMethods({ keys, getSettings: () => ({ ...defaultSettings(), tier }), profiles }),
        });
    };
    const ask = async (handler: ReturnType<typeof handlerFor>, params: unknown) =>
        JSON.parse(
            String(await handler(JSON.stringify({ jsonrpc: '2.0', id: 1, method: AWS_CREDENTIAL_METHOD, params })))
        );

    it('answers the credential_process shape with the opened key', async () => {
        const answer = await ask(handlerFor(), { cloudId: '1000001', grantId: 'g1' });
        expect(answer.result).toEqual({
            Version: 1,
            AccessKeyId: SEAL_VECTOR.plain.accessKeyId,
            SecretAccessKey: SEAL_VECTOR.plain.secretAccessKey,
            SessionToken: SEAL_VECTOR.plain.sessionToken,
            Expiration: new Date(NOW + 3600_000).toISOString(),
        });
    });

    it('answers -32000 with the fixed sentence and the code', async () => {
        const answer = await ask(handlerFor(httpError(403, 'grant disabled')), { cloudId: '1000001', grantId: 'g1' });
        expect(answer.error).toEqual({
            code: -32000,
            message: 'Access keys are turned off for this cloud.',
            data: { code: 'grant_disabled' },
        });
    });

    it('gives no key while agent access is off', async () => {
        const answer = await ask(handlerFor(undefined, 'off'), { cloudId: '1000001', grantId: 'g1' });
        expect(answer.error).toMatchObject({ code: -32000, data: { code: 'tier_off' } });
    });

    it('gives keys only for the grant the AWS profile names', async () => {
        const other = await ask(handlerFor(), { cloudId: '1000001', grantId: 'g2' });
        expect(other.error).toEqual({
            code: -32000,
            message: NOT_IN_PROFILE_MESSAGE,
            data: { code: 'grant_not_in_profile' },
        });
        const unknown = await ask(handlerFor(), { cloudId: '1000002', grantId: 'g1' });
        expect(unknown.error).toMatchObject({ data: { code: 'grant_not_in_profile' } });
    });

    it('serves the grant cloud_grant_use wrote and refuses one it did not', async () => {
        const { run, relay } = setup();
        await run('cloud_grant_use', { cloudId: '1000001', grantId: 'g1' });
        const keys = createGrantKeys({ receive: relay.receive, now: () => NOW });
        const profiles = createGrantProfileWriter({ program: ['dou'], profileDir: '/p', dev: false }, home);
        const handler = createMcpHandler({
            tools: [],
            name: 'dou',
            version: '0',
            methods: cloudGrantMethods({ keys, getSettings: () => ({ ...defaultSettings(), tier: 'read' }), profiles }),
        });
        expect((await ask(handler, { cloudId: '1000001', grantId: 'g1' })).error).toBeUndefined();
        expect((await ask(handler, { cloudId: '1000001', grantId: 'g2' })).error).toMatchObject({
            data: { code: 'grant_not_in_profile' },
        });
    });

    it('refuses a call without both ids', async () => {
        const answer = await ask(handlerFor(), { cloudId: '1000001' });
        expect(answer.error).toMatchObject({ code: -32000, data: { code: 'bad_params' } });
    });
});

describe('receiveThrough', () => {
    const body = {
        grantId: 'g1',
        seal$: { v: 1 as const, jwk: { kty: 'EC' as const, crv: 'P-256' as const, x: 'x', y: 'y' } },
    };

    it('forwards to the repository method', async () => {
        const seen: unknown[] = [];
        const repository = {
            fetchCloudCatalog: async () => ({ list: [] }),
            fetchCloudGrants: async () => ({ list: [] }),
            async receiveCloudGrantKey(cloudId: string, sent: unknown) {
                seen.push([cloudId, sent]);
                return { grant$: { id: 'g1', kind: 'session' }, region: 'r', expiresAt: 1, sealed$: {} };
            },
        };
        await receiveThrough(() => repository)('1000001', body);
        expect(seen).toEqual([['1000001', body]]);
    });
});

describe('Studio grant methods', () => {
    it('list and use grants for the person while agent access is off', async () => {
        const { studio, run } = setup('off');
        await expect(run('cloud_grants_list')).rejects.toMatchObject({ code: 'tier_off' });
        const listed = (await studio['dou/mini-app/grants']({})) as { clouds: { cloudId: string }[] };
        expect(listed.clouds.map(c => c.cloudId)).toEqual(['1000001']);
        const used = (await studio['dou/mini-app/grant/use']({ cloudId: '1000001' })) as Record<string, unknown>;
        expect(used).toMatchObject({ profile: 'dou-prod-1000001', refresh: 'auto' });
        for (const secret of SECRETS) expect(JSON.stringify(used)).not.toContain(secret);
    });
});
