import { isAbsolute } from 'node:path';

import { AgentToolError, READ_ONLY } from '@chatic/agent-tools';
import type { Settings, ToolAnnotations, ToolDef } from '@chatic/agent-tools';

import { deployMiniApp, packMiniApp } from '../deploy/deploy';
import type { DeployDeps, MiniAppDeployInput } from '../deploy/deploy';
import { DeployError } from '../deploy/errors';
import { REQUEST_FILE_LIMIT_BYTES } from '../deploy/pack';

export const DEPLOY_READ_TOOLS = ['mini_app_pack'] as const;
export const DEPLOY_ASK_TOOLS = ['mini_app_deploy'] as const;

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
    deps?: () => DeployDeps;
}

export const deployTools = ({ getSettings, deps = () => ({ env: process.env }) }: DeployToolOptions): ToolDef[] => {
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
            description: `Deploy a built mini app folder to the shared site of a DoU cloud, publicly: finds the cloud's deploy installer, uploads the folder through it, waits until the site address serves the new files and answers { status: "completed", url, deployId, receipt, project, stage, region, profile, files, bytes, zipBytes }. awsProfile is the AWS profile of the access key the cloud's owner issued (a credential_process profile); no other AWS credentials are used. The receipt is written to .dou-deploy/ next to the folder. Errors name a reason: project_required, bad_project, name_taken (a page of another deploy is at that address; ask the person, then pass replace: true), request_too_large (over the ${REQUEST_FILE_LIMIT_BYTES}-byte request limit), no_profile, not_a_grant_profile, credentials_rejected, forbidden, no_installer, no_site, locked, site_refused, invalidation_running and unknown_outcome (do not deploy again; resume with the receipt it names). Say what will be published and where before calling it.`,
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
                return deployMiniApp(
                    { ...values, profile, ...(input['replace'] === true ? { replace: true } : {}) },
                    deps()
                ).catch(error => {
                    throw asToolError(error);
                });
            },
        },
    ];
};
