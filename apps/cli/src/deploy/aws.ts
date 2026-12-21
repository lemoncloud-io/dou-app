import { DeployError, STOP } from './errors';
import type { DeployStage } from './errors';
import { signRequest } from './sigv4';
import type { AwsCredentials } from './sigv4';

export const DEFAULT_REGION = 'ap-northeast-2';
export const DEFAULT_TIMEOUT_MS = 35_000;
export const DEFAULT_WAIT_MS = 60_000;
export const DEFAULT_POLL_MS = 1_000;
export const DEFAULT_BUDGET_MS = 100_000;
export const END_RESERVE_MS = 5_000;

const CLOUDFRONT_REGION = 'us-east-1';
const INSTALLER_NAME_RE = /^(dev|prod)-eureka-deploy-api$/;
const SITE_BUCKET_RE = /^(.+-sites)\.s3\.([a-z0-9-]+\.)?amazonaws\.com$/;
const MANAGED_TAG_RE = /<Tag>\s*<Key>deploy-managed<\/Key>\s*<Value>true<\/Value>\s*<\/Tag>/;
const INSTALLER_ERROR_RE = /^(\d{3}) [A-Z][A-Z ]*/;

export const TOOL = {
    names: 'lemon.deploy.resolve-names@1',
    begin: 'lemon.deploy.begin@1',
    put: 'aws.s3.put-object@1',
    sync: 'aws.s3.sync-archive@1',
    end: 'lemon.deploy.end@1',
    invalidation: 'aws.cloudfront.create-invalidation@1',
} as const;

export const SITE_TOOLS: readonly string[] = [TOOL.names, TOOL.begin, TOOL.end, TOOL.put, TOOL.sync, TOOL.invalidation];

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface DeployContext {
    credentials: AwsCredentials;
    profile: string;
    region: string;
    fetch: FetchLike;
    timeoutMs: number;
    waitMs: number;
    pollMs: number;
    deadline: number;
}

export interface SharedSite {
    bucket: string;
    distributionId: string;
    domain: string;
}

export interface Installer {
    endpoint: string;
    account: string;
    apiName: string;
    site: SharedSite;
}

export interface ToolResult {
    http: number;
    status?: string;
    verified?: boolean;
    output?: Record<string, unknown>;
    error?: { from: 'installer' | 'gateway'; message: string };
}

export const timeoutSignal = (ms: number): AbortSignal => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms).unref();
    return controller.signal;
};

export const timeLeft = (ctx: Pick<DeployContext, 'deadline'>): number => ctx.deadline - Date.now();

export const requestMs = (ctx: Pick<DeployContext, 'deadline' | 'timeoutMs'>, reserveMs = 0): number =>
    Math.max(1, Math.floor(Math.min(ctx.timeoutMs, timeLeft(ctx) - reserveMs)));

export const parseJson = (text: string): Record<string, unknown> | undefined => {
    try {
        const value: unknown = JSON.parse(text);
        return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

export const unknownOutcome = (tool: string, what: string): DeployError =>
    new DeployError(
        3,
        'upload',
        'unknown-outcome',
        `${tool}: ${what}; the outcome is unknown.\nDo not deploy again now. Stop and tell the user; the receipt under .dou-deploy/ names the step.`
    );

export const readFailed = (stage: DeployStage, what: string, http: number): DeployError =>
    http === 403
        ? new DeployError(
              1,
              stage,
              'forbidden',
              `${what}: this access key may not make this call.\n${STOP} the access key lacks permission for ${what}; the cloud owner must grant it.`
          )
        : new DeployError(
              1,
              stage,
              'tool-failed',
              `${what}: ${http ? `HTTP ${http} or a failed answer` : 'no answer'}; nothing was written.\n${STOP} ${what} failed, so nothing was deployed.`
          );

interface SignedCall {
    method: string;
    url: string;
    service: string;
    region?: string;
    headers?: Record<string, string>;
    body?: string;
}

const signedHeaders = (ctx: DeployContext, call: SignedCall): Record<string, string> => {
    const { host: _host, ...headers } = signRequest({
        method: call.method,
        url: call.url,
        headers: call.headers ?? {},
        ...(call.body !== undefined ? { body: call.body } : {}),
        service: call.service,
        region: call.region ?? ctx.region,
        credentials: ctx.credentials,
    });
    return headers;
};

export const signedRead = (ctx: DeployContext, call: SignedCall): Promise<{ http: number; text: string }> =>
    ctx
        .fetch(call.url, {
            method: call.method,
            headers: signedHeaders(ctx, call),
            ...(call.body !== undefined ? { body: call.body } : {}),
            signal: timeoutSignal(requestMs(ctx)),
        })
        .then(async r => ({ http: r.status, text: await r.text() }))
        .catch(() => ({ http: 0, text: '' }));

export const whoami = async (ctx: DeployContext, stage: DeployStage = 'doctor'): Promise<{ account: string }> => {
    const res = await signedRead(ctx, {
        method: 'POST',
        url: `https://sts.${ctx.region}.amazonaws.com/`,
        service: 'sts',
        headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
        body: 'Action=GetCallerIdentity&Version=2011-06-15',
    });
    if (res.http === 403) {
        throw new DeployError(
            1,
            stage,
            'credentials-rejected',
            `STS rejected the keys of profile ${ctx.profile}.\n${STOP} the access key was rejected; ask the cloud owner for a new key.`
        );
    }
    const account = /<Account>(\d{12})<\/Account>/.exec(res.text)?.[1];
    if (res.http !== 200 || !account) throw readFailed(stage, 'STS GetCallerIdentity', res.http);
    return { account };
};

const xmlValue = (xml: string, tag: string): string | undefined =>
    new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1];

interface Summary {
    id?: string;
    arn?: string;
    domain?: string;
    bucket?: string;
}

const parseSummary = (block: string): Summary => {
    const origins = /<Origins>[\s\S]*<\/Origins>/.exec(block)?.[0] ?? '';
    const own = block.replace(origins, '');
    const bucket = [...origins.matchAll(/<DomainName>([^<]*)<\/DomainName>/g)]
        .map(m => SITE_BUCKET_RE.exec(m[1] ?? '')?.[1])
        .find(Boolean);
    const id = xmlValue(own, 'Id');
    const arn = xmlValue(own, 'ARN');
    const domain = xmlValue(own, 'CNAME') ?? xmlValue(own, 'DomainName');
    return {
        ...(id ? { id } : {}),
        ...(arn ? { arn } : {}),
        ...(domain ? { domain } : {}),
        ...(bucket ? { bucket } : {}),
    };
};

const cloudfrontRead = async (
    ctx: DeployContext,
    pathAndQuery: string,
    what: string,
    expect: RegExp
): Promise<string> => {
    const res = await signedRead(ctx, {
        method: 'GET',
        url: `https://cloudfront.amazonaws.com${pathAndQuery}`,
        service: 'cloudfront',
        region: CLOUDFRONT_REGION,
    });
    if (res.http !== 200 || !expect.test(res.text)) throw readFailed('find', what, res.http);
    return res.text;
};

const listDistributions = async (ctx: DeployContext, marker = '', sent: string[] = []): Promise<Summary[]> => {
    const xml = await cloudfrontRead(
        ctx,
        `/2020-05-31/distribution${marker ? `?Marker=${encodeURIComponent(marker)}` : ''}`,
        'CloudFront ListDistributions',
        /<DistributionList[\s>]/
    );
    const page = [...xml.matchAll(/<DistributionSummary>([\s\S]*?)<\/DistributionSummary>/g)].map(m =>
        parseSummary(m[1] ?? '')
    );
    if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) return page;
    const next = xmlValue(xml, 'NextMarker');
    const walked = [...sent, marker];
    if (!next || walked.includes(next)) throw readFailed('find', 'CloudFront ListDistributions', 200);
    return [...page, ...(await listDistributions(ctx, next, walked))];
};

export const findSite = async (ctx: DeployContext): Promise<SharedSite> => {
    const candidates = (await listDistributions(ctx)).filter(d => d.bucket && d.id);
    const tagged = await Promise.all(
        candidates.map(d =>
            cloudfrontRead(
                ctx,
                `/2020-05-31/tagging?Resource=${encodeURIComponent(d.arn ?? '')}`,
                'CloudFront ListTagsForResource',
                /<Tags[\s>]/
            ).then(xml => MANAGED_TAG_RE.test(xml))
        )
    );
    const sites = candidates.filter((_, i) => tagged[i]);
    const [site] = sites;
    if (!site?.bucket || !site.id || !site.domain) {
        throw new DeployError(
            1,
            'find',
            'no-site',
            `this AWS account has no shared site (a CloudFront distribution in front of a *-sites bucket, tagged deploy-managed=true).\n${STOP} this cloud has no shared site to deploy to; the cloud owner must set one up.`
        );
    }
    if (sites.length > 1) {
        const named = sites.map(d => `${d.domain} (${d.id})`).join(', ');
        throw new DeployError(
            1,
            'find',
            'many-sites',
            `found ${sites.length} shared sites: ${named}.\n${STOP} this cloud has more than one shared site; the cloud owner must say which one to use.`
        );
    }
    return { bucket: site.bucket, distributionId: site.id, domain: site.domain };
};

export const findInstaller = async (ctx: DeployContext): Promise<Installer> => {
    const { account } = await whoami(ctx, 'find');
    const res = await signedRead(ctx, {
        method: 'GET',
        url: `https://apigateway.${ctx.region}.amazonaws.com/restapis?limit=500`,
        service: 'apigateway',
    });
    const list = parseJson(res.text);
    if (res.http !== 200 || !list) throw readFailed('find', 'GET /restapis', res.http);
    const embedded = list['_embedded'] as Record<string, unknown> | undefined;
    const apis = [list['item'] ?? embedded?.['item'] ?? []].flat() as { id?: unknown; name?: unknown }[];
    const found = apis.filter(
        (x): x is { id: string; name: string } =>
            typeof x?.id === 'string' && typeof x.name === 'string' && INSTALLER_NAME_RE.test(x.name)
    );
    const [api] = found;
    if (!api) {
        throw new DeployError(
            1,
            'find',
            'no-installer',
            `this AWS account has no deploy installer (<stage>-eureka-deploy-api).\n${STOP} this cloud has no deploy installer; the cloud owner must install one.`
        );
    }
    if (found.length > 1) {
        throw new DeployError(
            1,
            'find',
            'many-installers',
            `found ${found.length} installers: ${found.map(x => x.name).join(', ')}.\n${STOP} the cloud owner must say which installer to use.`
        );
    }
    const installerStage = api.name.split('-')[0] ?? '';
    const endpoint = `https://${api.id}.execute-api.${ctx.region}.amazonaws.com/${installerStage}`;
    const site = await findSite(ctx);
    return { endpoint, account, apiName: api.name, site };
};

export const appToolUrl = (endpoint: string, app: string, tool: string, deployId?: string): string =>
    `${endpoint}/tools/${encodeURIComponent(app)}/${encodeURIComponent(tool)}${deployId ? `?deployId=${encodeURIComponent(deployId)}` : ''}`;

export const callTool = async (
    ctx: DeployContext,
    endpoint: string,
    app: string,
    tool: string,
    input: object,
    { deployId }: { deployId?: string } = {}
): Promise<ToolResult> => {
    const url = appToolUrl(endpoint, app, tool, deployId);
    const body = JSON.stringify(input);
    const headers = signedHeaders(ctx, {
        method: 'POST',
        url,
        headers: { 'content-type': 'application/json' },
        body,
        service: 'execute-api',
    });
    const ms = requestMs(ctx);
    const { http, text } = await ctx
        .fetch(url, { method: 'POST', headers, body, signal: timeoutSignal(ms) })
        .then(async r => ({ http: r.status, text: await r.text() }))
        .catch(() => {
            throw unknownOutcome(tool, `no answer within ${ms} ms`);
        });
    const json = parseJson(text);
    const is2xx = http >= 200 && http < 300;
    if (is2xx && typeof json?.['status'] === 'string' && typeof json['verified'] === 'boolean') {
        const output = json['output'];
        const raw = json['error'];
        const error =
            typeof raw === 'string'
                ? raw
                : typeof raw === 'object' && raw !== null
                  ? String((raw as Record<string, unknown>)['message'] ?? '')
                  : undefined;
        return {
            http,
            status: json['status'],
            verified: json['verified'],
            ...(typeof output === 'object' && output !== null ? { output: output as Record<string, unknown> } : {}),
            ...(error !== undefined ? { error: { from: 'installer' as const, message: error } } : {}),
        };
    }
    if (is2xx) throw unknownOutcome(tool, `HTTP ${http} without a tool result`);
    const m = INSTALLER_ERROR_RE.exec(text);
    const from = m && Number(m[1]) === http ? 'installer' : 'gateway';
    if (from === 'gateway' && http >= 500) throw unknownOutcome(tool, `the gateway answered HTTP ${http}`);
    return { http, error: { from, message: text } };
};

export const passed = (res: ToolResult): boolean => res.status === 'succeeded' && res.verified === true;

export const asReadFailure =
    (stage: DeployStage, tool: string) =>
    (error: unknown): never => {
        throw error instanceof DeployError && error.code === 3 ? readFailed(stage, tool, 0) : error;
    };

export const checkInstaller = async (
    ctx: DeployContext,
    endpoint: string,
    project: string
): Promise<{ deployId?: string }> => {
    const res = await signedRead(ctx, { method: 'GET', url: `${endpoint}/tools`, service: 'execute-api' });
    const list = parseJson(res.text)?.['list'];
    if (res.http !== 200 || !Array.isArray(list)) throw readFailed('check', 'GET /tools', res.http);
    const have = (list as { tool?: unknown; version?: unknown }[]).map(x => `${String(x?.tool)}@${String(x?.version)}`);
    const missing = SITE_TOOLS.filter(x => !have.includes(x));
    if (missing.length) {
        throw new DeployError(
            1,
            'check',
            'installer-tool-missing',
            `the installer lacks: ${missing.join(', ')}.\n${STOP} the deploy installer is missing tools; the cloud owner must update it.`
        );
    }
    const names = await callTool(ctx, endpoint, project, TOOL.names, { project }).catch(
        asReadFailure('check', TOOL.names)
    );
    if (!passed(names) || !names.output?.['short']) throw readFailed('check', TOOL.names, names.http);
    const deployId = names.output['deployId'];
    return typeof deployId === 'string' ? { deployId } : {};
};
