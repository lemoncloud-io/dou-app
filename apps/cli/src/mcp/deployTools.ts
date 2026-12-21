import { isAbsolute } from 'node:path';

import { AgentToolError, READ_ONLY } from '@chatic/agent-tools';
import type { Settings, ToolAnnotations, ToolDef } from '@chatic/agent-tools';

import type { AgentDeploySwitch } from '../deploy/agentDeploy';
import { packMiniApp } from '../deploy/deploy';
import type { DeployDeps, MiniAppDeployInput } from '../deploy/deploy';
import { DeployError } from '../deploy/errors';
import { findReceipt, readReceiptSummary, runDeploy } from '../deploy/history';
import type { DeployHistory, DeployRun } from '../deploy/history';
import { awsProfileOwner, ownKeyRunner } from '../deploy/ownKeys';
import type { OwnKeySource } from '../deploy/ownKeys';
import { REQUEST_FILE_LIMIT_BYTES } from '../deploy/pack';
import type { RpcMethod } from './server';

export const DEPLOY_READ_TOOLS = ['mini_app_pack', 'mini_app_deploy_status', 'mini_app_deploys'] as const;
export const DEPLOY_ASK_TOOLS = ['mini_app_deploy'] as const;

export const DEPLOY_OFF_MESSAGE =
    "Deploying by an agent is off for this DoU profile. Only the person turns it on, in DoU Studio's Agent tab; they can also deploy from the Studio Deploy tab themselves.";

const PUBLISHES: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

const asParams = (params: unknown): Record<string, unknown> =>
    typeof params === 'object' && params !== null && !Array.isArray(params) ? (params as Record<string, unknown>) : {};

const optionalString = (params: Record<string, unknown>, key: string): string | undefined => {
    const value = params[key];
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !value.trim()) {
        throw new AgentToolError('bad_params', `${key} must be a non-empty string`);
    }
    return value;
};

const absoluteFolder = (params: Record<string, unknown>): string | undefined => {
    const folder = optionalString(params, 'folder');
    if (folder !== undefined && !isAbsolute(folder)) {
        throw new AgentToolError('bad_params', 'folder must be an absolute path');
    }
    return folder;
};

const asToolError = (error: unknown): unknown =>
    error instanceof DeployError
        ? new AgentToolError(
              error.reason.replace(/-/g, '_'),
              `${error.message}\n(stage ${error.stage}, ${error.code === 3 ? 'outcome unknown' : 'nothing more to do here'})`
          )
        : error;

export interface DeployToolOptions {
    getSettings: () => Settings;
    history: DeployHistory;
    agentDeploy: Pick<AgentDeploySwitch, 'on'>;
    own?: OwnKeySource;
    deps?: () => DeployDeps;
}

const withOwnKeys = (deps: DeployDeps, own: OwnKeySource | undefined): DeployDeps =>
    own ? { ...deps, runProcess: ownKeyRunner(own, deps.runProcess) } : deps;

const checkBusy = (history: DeployHistory, input: MiniAppDeployInput): void => {
    const busy = input.folder ? history.running(input.folder) : undefined;
    if (busy) {
        throw new AgentToolError('busy', `Deploy run ${busy.id} of this folder is still running.`);
    }
};

const deployInput = (params: unknown): MiniAppDeployInput => {
    const input = asParams(params);
    if (input['replace'] !== undefined && typeof input['replace'] !== 'boolean') {
        throw new AgentToolError('bad_params', 'replace must be a boolean');
    }
    absoluteFolder(input);
    const fields = ['folder', 'project', 'stage', 'region', 'resume'] as const;
    const values = Object.fromEntries(
        fields.flatMap(key => {
            const value = optionalString(input, key);
            return value === undefined ? [] : [[key, value]];
        })
    ) as MiniAppDeployInput;
    const profile = optionalString(input, 'awsProfile');
    if (!profile) {
        throw new AgentToolError(
            'bad_params',
            'awsProfile is required: the AWS profile of the access key for that cloud'
        );
    }
    if (!values.stage) {
        throw new AgentToolError(
            'bad_params',
            'stage is required: dev or prod. Ask the person which one; there is no default.'
        );
    }
    return { ...values, profile, ...(input['replace'] === true ? { replace: true } : {}) };
};

const runParam = (history: DeployHistory, params: unknown): DeployRun => {
    const id = optionalString(asParams(params), 'id');
    const run = id ? history.get(id) : history.latest();
    if (!run) {
        throw new AgentToolError(
            'no_deploy',
            id ? `No deploy run ${id} in this DoU profile.` : 'This DoU profile has no deploy yet.'
        );
    }
    return run;
};

export const deployStatus = async (history: DeployHistory, params: unknown) => {
    const found = runParam(history, params);
    const run = found.state === 'unknown' && !found.receipt ? { ...found, receipt: await findReceipt(found) } : found;
    return { ...run, receiptSummary: run.receipt ? await readReceiptSummary(run.receipt) : null };
};

export const deployList = (history: DeployHistory, params: unknown) => {
    const input = asParams(params);
    const { limit } = input;
    if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1)) {
        throw new AgentToolError('bad_params', 'limit must be a positive integer');
    }
    const project = optionalString(input, 'project');
    return {
        runs: history.list({
            ...(typeof limit === 'number' ? { limit } : {}),
            ...(project ? { project } : {}),
        }),
    };
};

const RUN_FIELDS =
    '{ id, by (person or agent), state (running, completed, failed, unknown), step, startedAt, finishedAt, folder, project, stage, region, profile, url, deployId, receipt, reason, message, files, bytes }';

export const NOT_THIS_PROFILE_MESSAGE =
    'This AWS profile does not take its keys from this DoU profile, so an agent may not deploy with it here. Use the profile cloud_grant_use wrote for this DoU profile.';

export const deployTools = ({
    getSettings,
    history,
    agentDeploy,
    own,
    deps = () => ({ env: process.env }),
}: DeployToolOptions): ToolDef[] => {
    const allow = (needsWrite: boolean): void => {
        const { tier } = getSettings();
        if (tier === 'off') {
            throw new AgentToolError(
                'tier_off',
                'Agent access is off. Offer to turn it on with settings_update; the person approves it in the chat.'
            );
        }
        if (needsWrite && tier === 'read') {
            throw new AgentToolError('tier_read_only', 'The permission tier is read only, so this tool is refused.');
        }
    };
    return [
        {
            name: 'mini_app_pack',
            annotations: READ_ONLY,
            description: `Pack a built mini app folder the way mini_app_deploy would, without any AWS call: answers { folder, files, bytes, zipBytes, indexBytes, sha256, requestLimitBytes }. The deploy installer takes at most ${REQUEST_FILE_LIMIT_BYTES} bytes in one request, so a site whose zip or index.html is larger is refused here (request_too_large) before anything is uploaded. Dot files (but .well-known) and key files are never packed.`,
            inputSchema: {
                type: 'object',
                properties: {
                    folder: {
                        type: 'string',
                        description: 'Absolute path of the built site folder (holds index.html).',
                    },
                },
                required: ['folder'],
            },
            async handler(params) {
                allow(false);
                const folder = absoluteFolder(asParams(params));
                return packMiniApp(folder).catch(error => {
                    throw asToolError(error);
                });
            },
        },
        {
            name: 'mini_app_deploy',
            annotations: PUBLISHES,
            description: `Deploy a built mini app folder to the shared site of a DoU cloud, publicly: finds the cloud's deploy installer, uploads the folder through it, waits until the site address serves the new files and answers { status: "completed", url, deployId, receipt, project, stage, region, profile, files, bytes, zipBytes, runId }. It is refused with deploy_off until the person turns agent deploys on for this profile in DoU Studio's Agent tab; an agent cannot turn it on. Every run goes into the history mini_app_deploys reads. awsProfile is the AWS profile of the access key the cloud's owner issued (a credential_process profile); no other AWS credentials are used. The receipt is written to .dou-deploy/ next to the folder. Errors name a reason: deploy_off, not_this_profile (the AWS profile takes its keys from another DoU profile or tool), busy (a run of that folder is still open), project_required, bad_project, name_taken (a page of another deploy is at that address; ask the person, then pass replace: true), request_too_large (over the ${REQUEST_FILE_LIMIT_BYTES}-byte request limit), no_profile, not_a_grant_profile, credentials_rejected, forbidden, no_installer, no_site, locked, site_refused, invalidation_running and unknown_outcome (do not deploy again; resume with the receipt it names). Say what will be published and where before calling it.`,
            inputSchema: {
                type: 'object',
                properties: {
                    folder: {
                        type: 'string',
                        description: 'Absolute path of the built site folder (holds index.html).',
                    },
                    project: { type: 'string', description: 'Project name: a-z, 0-9 and -, 2 to 39 characters.' },
                    awsProfile: {
                        type: 'string',
                        description: 'The credential_process AWS profile of the access key for that cloud.',
                    },
                    stage: {
                        type: 'string',
                        enum: ['dev', 'prod'],
                        description: 'dev or prod; there is no default, so ask the person which one.',
                    },
                    region: { type: 'string' },
                    replace: {
                        type: 'boolean',
                        description: 'Replace a page another deploy left at the same address.',
                    },
                    resume: { type: 'string', description: 'receipt.json of a run that ended with unknown_outcome.' },
                },
                required: ['folder', 'project', 'awsProfile', 'stage'],
            },
            async handler(params) {
                allow(true);
                if (!agentDeploy.on()) throw new AgentToolError('deploy_off', DEPLOY_OFF_MESSAGE);
                const input = deployInput(params);
                const base = deps();
                if (own && input.profile) {
                    const owner = await awsProfileOwner(input.profile, own, base.env, base.home);
                    if (owner === 'other') throw new AgentToolError('not_this_profile', NOT_THIS_PROFILE_MESSAGE);
                }
                checkBusy(history, input);
                const { run, result, done } = runDeploy(history, 'agent', input, withOwnKeys(base, own));
                const outcome = await result.then(
                    deployed => ({ deployed }),
                    (error: unknown) => ({ error })
                );
                await done;
                if ('error' in outcome) throw asToolError(outcome.error);
                return { ...outcome.deployed, runId: run.id };
            },
        },
        {
            name: 'mini_app_deploy_status',
            annotations: READ_ONLY,
            description: `The state of one deploy run of this DoU profile, by the person in DoU Studio or by an agent: ${RUN_FIELDS} plus receiptSummary { status, startedAt, finishedAt, url, deployId, reason, steps [{ tool, state, http, ms }] } read from its receipt. Without id, the latest run. A run in state unknown must not be deployed again from scratch: resume it with its receipt. No key values or account numbers are given.`,
            inputSchema: {
                type: 'object',
                properties: {
                    id: { type: 'string', description: 'The run id mini_app_deploy or mini_app_deploys gave.' },
                },
            },
            async handler(params) {
                allow(false);
                return deployStatus(history, params);
            },
        },
        {
            name: 'mini_app_deploys',
            annotations: READ_ONLY,
            description: `The deploy history of this DoU profile, newest first: { runs [${RUN_FIELDS}] }. The DoU Studio Deploy tab and agents share this one history. limit (default 20), project to filter.`,
            inputSchema: {
                type: 'object',
                properties: {
                    limit: { type: 'integer', minimum: 1, maximum: 100 },
                    project: { type: 'string' },
                },
            },
            async handler(params) {
                allow(false);
                return deployList(history, params);
            },
        },
    ];
};

export interface DeployMethodOptions {
    history: DeployHistory;
    agentDeploy: AgentDeploySwitch;
    own?: OwnKeySource;
    deps?: () => DeployDeps;
}

export const DEPLOY_METHODS = [
    'dou/mini-app/pack',
    'dou/mini-app/deploy',
    'dou/mini-app/deploy/status',
    'dou/mini-app/deploys',
    'dou/mini-app/agent-deploy',
] as const;

export const deployMethods = ({
    history,
    agentDeploy,
    own,
    deps = () => ({ env: process.env }),
}: DeployMethodOptions): Record<(typeof DEPLOY_METHODS)[number], RpcMethod> => ({
    'dou/mini-app/pack': async params =>
        packMiniApp(absoluteFolder(asParams(params))).catch(error => {
            throw asToolError(error);
        }),
    'dou/mini-app/deploy': async params => {
        const input = deployInput(params);
        checkBusy(history, input);
        const { run } = runDeploy(history, 'person', input, withOwnKeys(deps(), own));
        return { run };
    },
    'dou/mini-app/deploy/status': async params => deployStatus(history, params),
    'dou/mini-app/deploys': async params => deployList(history, params),
    'dou/mini-app/agent-deploy': async params => {
        const { on } = asParams(params);
        if (on !== undefined && typeof on !== 'boolean') throw new AgentToolError('bad_params', 'on must be a boolean');
        return { on: typeof on === 'boolean' ? agentDeploy.set(on) : agentDeploy.on() };
    },
});
