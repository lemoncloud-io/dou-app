import { AgentToolError, READ_ONLY } from '@chatic/agent-tools';
import type { Settings, ToolAnnotations, ToolDef } from '@chatic/agent-tools';
import { RELAY_CLOUD_ID } from '@chatic/runtime/api';

import { AWS_CREDENTIAL_METHOD, isGrantId } from '../aws/awsConfig';
import type { GrantProfileWriter } from '../aws/awsConfig';
import { asApps, grantErrorCode, grantToolError } from '../aws/grantKeys';
import type { GrantKeys, ReceiveGrantKey } from '../aws/grantKeys';
import { tierGate } from './harnessTools';
import type { RpcMethod } from './server';

export const CLOUD_GRANT_READ_TOOLS = ['cloud_grants_list'] as const;
export const CLOUD_GRANT_ASK_TOOLS = ['cloud_grant_use'] as const;

const RECEIVES_KEY: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

export const CLOUD_GRANT_INSTRUCTIONS = [
    'To deploy to a DoU cloud with AWS, call cloud_grants_list, then cloud_grant_use, then run AWS commands with the returned profile.',
    'Each grant lists `apps` (per-app `perms`: read, edit, delete) and `canCreateApps`; a key can only work on the apps listed, and can create a new app only when `canCreateApps` is true.',
].join(' ');

const NO_GRANT_HINT = "Ask the cloud's owner in the DoU app for an access key if there is none.";

interface GrantRecord {
    id: string;
    name?: string;
    kind: string;
    status: string;
    expiresAt?: number;
    usedAt?: number;
    canCreateApps?: boolean;
    apps?: unknown;
}

interface GrantList {
    policy$?: { enabled?: boolean };
    list: GrantRecord[];
}

export interface GrantCloudRepository {
    fetchCloudCatalog(params?: Record<string, unknown>): Promise<{ list: unknown[] }>;
    fetchCloudGrants(cloudId: string, opts?: { mine?: boolean }): Promise<GrantList>;
    receiveCloudGrantKey: ReceiveGrantKey;
}

export interface CloudGrantToolOptions {
    getSettings: () => Settings;
    cloud: () => GrantCloudRepository;
    keys: GrantKeys;
    profiles: GrantProfileWriter;
}

const asParams = (params: unknown): Record<string, unknown> =>
    typeof params === 'object' && params !== null && !Array.isArray(params) ? (params as Record<string, unknown>) : {};

const idParam = (params: Record<string, unknown>, key: string, required: boolean): string | undefined => {
    const value = params[key];
    if (value === undefined && !required) return undefined;
    if (!isGrantId(value)) throw new AgentToolError('bad_params', `${key} must be a DoU id`);
    return value;
};

const isoOrNull = (value: unknown): string | null =>
    typeof value === 'number' && Number.isFinite(value) ? new Date(value).toISOString() : null;

const grantRow = (grant: GrantRecord) => ({
    id: grant.id,
    name: grant.name ?? null,
    kind: grant.kind,
    status: grant.status,
    expiresAt: isoOrNull(grant.expiresAt),
    usedAt: isoOrNull(grant.usedAt),
    canCreateApps: grant.canCreateApps === true,
    apps: asApps(grant.apps),
});

export const shellNotice = (profile: string): string =>
    `AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and AWS_SESSION_TOKEN in the shell override this profile. Unset them, then run AWS commands with AWS_PROFILE=${profile}.`;

const catalogClouds = async (cloud: GrantCloudRepository): Promise<{ cloudId: string; name: string | null }[]> => {
    const { list } = await cloud.fetchCloudCatalog({ limit: -1, joined: 1 });
    const seen = new Map<string, string | null>();
    for (const row of list) {
        const { id, name } = (row ?? {}) as { id?: unknown; name?: unknown };
        if (typeof id === 'string' && id !== RELAY_CLOUD_ID && !seen.has(id)) {
            seen.set(id, typeof name === 'string' ? name : null);
        }
    }
    return [...seen].map(([cloudId, name]) => ({ cloudId, name }));
};

export const cloudGrantTools = ({ getSettings, cloud, keys, profiles }: CloudGrantToolOptions): ToolDef[] => {
    const allow = tierGate(getSettings);
    return [
        {
            name: 'cloud_grants_list',
            annotations: READ_ONLY,
            description:
                'List your DoU access keys (grants) for AWS, per cloud you own or joined: { clouds [{ cloudId, name, enabled, grants [{ id, name, kind, status, expiresAt, usedAt, canCreateApps, apps [{ app, perms }] }] }], hint }. With cloudId, only that cloud. A cloud that could not be read carries error instead of grants. No key values are listed.',
            inputSchema: { type: 'object', properties: { cloudId: { type: 'string' } } },
            async handler(params) {
                allow(false);
                const cloudId = idParam(asParams(params), 'cloudId', false);
                const repository = cloud();
                const clouds = cloudId
                    ? [{ cloudId, name: null }]
                    : await catalogClouds(repository).catch(error => {
                          throw grantToolError(error);
                      });
                const rows = await Promise.all(
                    clouds.map(async ({ cloudId: id, name }) => {
                        try {
                            const grants = await repository.fetchCloudGrants(id, { mine: true });
                            return {
                                cloudId: id,
                                name,
                                enabled: grants.policy$?.enabled === true,
                                grants: grants.list.map(grantRow),
                            };
                        } catch (error) {
                            return { cloudId: id, name, error: grantErrorCode(error) };
                        }
                    })
                );
                return { clouds: rows, hint: NO_GRANT_HINT };
            },
        },
        {
            name: 'cloud_grant_use',
            annotations: RECEIVES_KEY,
            description:
                'Get a one-hour AWS key from a DoU access key (grant) and write the AWS profile dou-<stage>-<cloudId> to ~/.aws/config, so AWS commands run with AWS_PROFILE=dou-<stage>-<cloudId>. The profile asks this DoU engine for a fresh key by itself when the key nears its end (refresh: auto). Answers { profile, region, expiresAt, refresh, shell, canCreateApps, apps }; the key values never leave the engine. Without grantId the one active grant of yours for the cloud is used. Errors: no_grant, choose_grant (several are active; pass grantId), grant_ended, grant_disabled, rate_limited, aws_failed, seal_failed, profile_conflict (a profile of that name was not made by DoU), signed_out.',
            inputSchema: {
                type: 'object',
                properties: { cloudId: { type: 'string' }, grantId: { type: 'string' } },
                required: ['cloudId'],
            },
            async handler(params) {
                allow(true);
                const input = asParams(params);
                const cloudId = idParam(input, 'cloudId', true) as string;
                let grantId = idParam(input, 'grantId', false);
                await profiles.check(cloudId);
                if (!grantId) {
                    const { list } = await cloud()
                        .fetchCloudGrants(cloudId, { mine: true })
                        .catch(error => {
                            throw grantToolError(error);
                        });
                    const active = list.filter(grant => grant.status === 'active');
                    if (active.length === 0) {
                        throw new AgentToolError(
                            'no_grant',
                            `You have no active DoU access key for cloud ${cloudId}. ${NO_GRANT_HINT}`
                        );
                    }
                    if (active.length > 1) {
                        const choices = active.map(grant => ({ id: grant.id, name: grant.name ?? null }));
                        throw new AgentToolError(
                            'choose_grant',
                            `Several access keys are active for cloud ${cloudId}; call again with grantId, one of ${JSON.stringify(choices)}`
                        );
                    }
                    grantId = active[0]?.id;
                    if (!isGrantId(grantId)) throw new AgentToolError('no_grant', NO_GRANT_HINT);
                }
                const key = await keys.get(cloudId, grantId);
                const profile = await profiles.write({ cloudId, grantId, region: key.region });
                return {
                    profile,
                    region: key.region,
                    expiresAt: new Date(key.expiresAt).toISOString(),
                    refresh: 'auto',
                    shell: shellNotice(profile),
                    canCreateApps: key.canCreateApps,
                    apps: key.apps.map(({ app, perms }) => ({ app, perms: [...perms] })),
                };
            },
        },
    ];
};

export const CLOUD_GRANT_STUDIO_METHODS = {
    'dou/mini-app/grants': 'cloud_grants_list',
    'dou/mini-app/grant/use': 'cloud_grant_use',
} as const;

export const cloudGrantStudioMethods = (options: CloudGrantToolOptions): Record<string, RpcMethod> => {
    const asPerson = cloudGrantTools({ ...options, getSettings: () => ({ ...options.getSettings(), tier: 'write' }) });
    return Object.fromEntries(
        Object.entries(CLOUD_GRANT_STUDIO_METHODS).map(([method, name]) => {
            const tool = asPerson.find(t => t.name === name);
            if (!tool) throw new Error(`no tool ${name}`);
            return [method, (params: unknown) => tool.handler(params)];
        })
    );
};

export const NOT_IN_PROFILE_MESSAGE =
    'This DoU profile gives AWS keys only for the access key its AWS profile names. To use another one, run cloud_grant_use.';

export const cloudGrantMethods = ({
    keys,
    getSettings,
    profiles,
}: {
    keys: GrantKeys;
    getSettings: () => Settings;
    profiles: Pick<GrantProfileWriter, 'grantOf'>;
}): Record<string, RpcMethod> => ({
    [AWS_CREDENTIAL_METHOD]: async params => {
        if (getSettings().tier === 'off') {
            throw new AgentToolError('tier_off', 'Agent access is off for this DoU profile, so it gives no AWS keys.');
        }
        const input = asParams(params);
        const cloudId = idParam(input, 'cloudId', true) as string;
        const grantId = idParam(input, 'grantId', true) as string;
        if ((await profiles.grantOf(cloudId)) !== grantId) {
            throw new AgentToolError('grant_not_in_profile', NOT_IN_PROFILE_MESSAGE);
        }
        const key = await keys.get(cloudId, grantId);
        return {
            Version: 1,
            AccessKeyId: key.accessKeyId,
            SecretAccessKey: key.secretAccessKey,
            SessionToken: key.sessionToken,
            Expiration: new Date(key.expiresAt).toISOString(),
        };
    },
});

export const receiveThrough =
    (cloud: () => GrantCloudRepository): ReceiveGrantKey =>
    (cloudId, body) =>
        cloud().receiveCloudGrantKey(cloudId, body);
