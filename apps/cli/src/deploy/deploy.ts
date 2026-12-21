import { basename, dirname, resolve } from 'node:path';

import {
    DEFAULT_BUDGET_MS,
    DEFAULT_POLL_MS,
    DEFAULT_REGION,
    DEFAULT_TIMEOUT_MS,
    DEFAULT_WAIT_MS,
    checkInstaller,
    findInstaller,
} from './aws';
import type { DeployContext, FetchLike } from './aws';
import { loadProfileCredentials } from './awsProfile';
import type { RunProcess } from './awsProfile';
import { DeployError, inputError, unexpected } from './errors';
import type { DeployStage } from './errors';
import { REQUEST_FILE_LIMIT_BYTES, checkSiteFolder, packSite } from './pack';
import { folderFor, siteUrlFor, uploadSite } from './upload';
import type { Deployed } from './upload';

export const DEPLOY_STAGES = ['dev', 'prod'] as const;
export type DeployStageName = (typeof DEPLOY_STAGES)[number];

const REGION_RE = /^[a-z]{2}(-[a-z]+)+-\d$/;

export interface MiniAppDeployInput {
    folder?: string;
    project?: string;
    profile?: string;
    stage?: string;
    region?: string;
    resume?: string;
    replace?: boolean;
}

export interface DeployDeps {
    env: Record<string, string | undefined>;
    home?: string;
    fetch?: FetchLike;
    runProcess?: RunProcess;
    now?: () => number;
    timeoutMs?: number;
    waitMs?: number;
    pollMs?: number;
    budgetMs?: number;
    onStep?: (stage: DeployStage) => void;
}

export interface PackSummary {
    folder: string;
    files: number;
    bytes: number;
    zipBytes: number;
    indexBytes: number;
    sha256: string;
    requestLimitBytes: number;
}

export interface MiniAppDeployed extends Deployed {
    project: string;
    stage: DeployStageName;
    region: string;
    profile: string;
    files: number;
    bytes: number;
    zipBytes: number;
}

export const projectName = (raw: string): string => {
    const name = String(raw)
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');
    if (name.length < 2) throw new Error(`project name "${name}" needs at least two characters`);
    if (name.length > 39) throw new Error(`project name "${name}" is longer than 39 characters`);
    if (name.startsWith('eureka-deploy')) throw new Error(`project name "${name}" must not start with eureka-deploy`);
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`project name "${name}" must start with a letter`);
    return name;
};

const suggestedName = (folder: string): string => {
    const full = resolve(folder);
    const base = basename(full);
    const from = ['dist', 'build', 'out'].includes(base) ? basename(dirname(full)) : base;
    try {
        return projectName(from);
    } catch {
        return '<name>';
    }
};

const checkProject = (project: string | undefined, folder: string): string => {
    if (!project) {
        throw inputError(
            'project-required',
            `a project name is required; suggested: ${suggestedName(folder)}.\nAsk the user for the name, then deploy again with it.`
        );
    }
    let fixed: string;
    try {
        fixed = projectName(project);
    } catch (error) {
        throw inputError(
            'bad-project',
            `${error instanceof Error ? error.message : String(error)}.\nChoose another project name.`
        );
    }
    if (fixed !== project) {
        throw inputError(
            'bad-project',
            `project name "${project}" must use only a-z, 0-9 and -.\nUse ${fixed} instead.`
        );
    }
    return project;
};

const checkStage = (stage: string | undefined): DeployStageName => {
    const value = stage ?? 'dev';
    if (!(DEPLOY_STAGES as readonly string[]).includes(value)) {
        throw inputError(
            'bad-input',
            `stage must be dev or prod, got "${value}".\nAsk the user which stage to deploy to.`
        );
    }
    return value as DeployStageName;
};

const checkRegion = (region: string): string => {
    if (!REGION_RE.test(region)) {
        throw inputError('bad-input', `"${region}" is not an AWS region.\nUse a region such as ${DEFAULT_REGION}.`);
    }
    return region;
};

export const packMiniApp = async (folder: string | undefined): Promise<PackSummary> => {
    const dir = await checkSiteFolder(folder);
    const artifact = await packSite(resolve(dir));
    return {
        folder: resolve(dir),
        files: artifact.files,
        bytes: artifact.bytes,
        zipBytes: artifact.zip.length,
        indexBytes: artifact.index.length,
        sha256: artifact.sha256,
        requestLimitBytes: REQUEST_FILE_LIMIT_BYTES,
    };
};

const guarded = async <T>(stage: DeployStage, work: () => Promise<T>): Promise<T> => {
    try {
        return await work();
    } catch (error) {
        throw error instanceof DeployError ? error : unexpected(stage);
    }
};

const stepper =
    (deps: DeployDeps) =>
    async <T>(stage: DeployStage, work: () => Promise<T>): Promise<T> => {
        deps.onStep?.(stage);
        return guarded(stage, work);
    };

export const deployMiniApp = async (input: MiniAppDeployInput, deps: DeployDeps): Promise<MiniAppDeployed> => {
    const started = (deps.now ?? Date.now)();
    const step = stepper(deps);
    deps.onStep?.('input');
    const dir = resolve(await checkSiteFolder(input.folder));
    const project = checkProject(input.project, dir);
    const stage = checkStage(input.stage);
    if (input.region !== undefined) checkRegion(input.region);
    const profile = input.profile ?? deps.env['AWS_PROFILE'];
    if (!profile) {
        throw inputError(
            'profile-required',
            'an AWS profile is required.\nGet an access key for the cloud to deploy to from its owner (a credential_process AWS profile), then deploy again with that profile.'
        );
    }
    await step('pack', () => packSite(dir));
    const credentials = await step('credentials', () =>
        loadProfileCredentials(profile, {
            env: deps.env,
            ...(deps.home ? { home: deps.home } : {}),
            ...(deps.runProcess ? { runProcess: deps.runProcess } : {}),
            ...(deps.now ? { now: deps.now } : {}),
        })
    );
    const region = checkRegion(input.region ?? credentials.region ?? DEFAULT_REGION);
    const ctx: DeployContext = {
        credentials,
        profile,
        region,
        fetch: deps.fetch ?? ((url, init) => fetch(url, init)),
        timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        waitMs: deps.waitMs ?? DEFAULT_WAIT_MS,
        pollMs: deps.pollMs ?? DEFAULT_POLL_MS,
        deadline: started + (deps.budgetMs ?? DEFAULT_BUDGET_MS),
    };
    const found = await step('find', () => findInstaller(ctx));
    const { deployId } = await step('check', () => checkInstaller(ctx, found.endpoint, project));
    const base = deployId ? new URL(siteUrlFor(found.site, folderFor(deployId, stage, region))).pathname : undefined;
    const artifact = await step('pack', () => packSite(dir, base ? { base } : {}));
    const deployed = await step('upload', () =>
        uploadSite(ctx, {
            endpoint: found.endpoint,
            account: found.account,
            site: found.site,
            siteDir: dir,
            workDir: dirname(dir),
            project,
            stage,
            artifact,
            ...(input.resume ? { resume: input.resume } : {}),
            ...(input.replace ? { replace: true } : {}),
        })
    );
    return {
        ...deployed,
        project,
        stage,
        region,
        profile,
        files: artifact.files,
        bytes: artifact.bytes,
        zipBytes: artifact.zip.length,
    };
};
