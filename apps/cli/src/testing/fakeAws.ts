import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SITE_TOOLS } from '../deploy/aws';
import type { FetchLike } from '../deploy/aws';

export const FAKE_ACCOUNT = '123456789012';
export const FAKE_DOMAIN = 'd111111abcdef8.cloudfront.net';
export const FAKE_BUCKET = 'example-sites';
export const FAKE_API_ID = 'a1b2c3d4e5';

export interface FakeCall {
    method: string;
    url: string;
    signed: boolean;
    body?: string;
}

export interface FakeAwsOptions {
    siteDir: string;
    deployId?: string;
    installers?: string[];
    taken?: boolean;
    toolAnswer?: (tool: string) => { http: number; body: unknown } | undefined;
}

export interface FakeAws {
    fetch: FetchLike;
    calls: FakeCall[];
    tools: () => string[];
}

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const xml = (body: string): Response => new Response(body, { status: 200 });

const DISTRIBUTIONS = `<DistributionList><IsTruncated>false</IsTruncated><Items><DistributionSummary><Id>E2EXAMPLE</Id><ARN>arn:aws:cloudfront::${FAKE_ACCOUNT}:distribution/E2EXAMPLE</ARN><DomainName>${FAKE_DOMAIN}</DomainName><Origins><Items><Origin><Id>o1</Id><DomainName>${FAKE_BUCKET}.s3.ap-northeast-2.amazonaws.com</DomainName></Origin></Items></Origins></DistributionSummary></Items></DistributionList>`;

const TAGS = '<Tags><Items><Tag><Key>deploy-managed</Key><Value>true</Value></Tag></Items></Tags>';

export const APP_ROUTE_DENIED = [
    /^aws\.s3\.ensure-public-object@/,
    /^aws\.cloudfront\.ensure-(origin-access|distribution|directory-index)@/,
    /^aws\.(route53|acm|kms|cognito)\./,
    /^lemon\.(keys\.rotate|identity\.ensure|codes\.ensure-delegation|deploy\.unlock)@/,
    /^lemon\.os2\./,
];

const appRouteRefusal = (
    app: string,
    tool: string,
    input: Record<string, unknown>,
    derived: string
): { http: number; text: string } | undefined => {
    if (APP_ROUTE_DENIED.some(re => re.test(tool))) {
        return { http: 403, text: `403 NOT ALLOWED - tool[${tool}] is not available on an app route` };
    }
    if ('component' in input) return { http: 400, text: '400 INVALID - @component is not accepted on an app route' };
    if ('project' in input && input['project'] !== app) {
        return { http: 403, text: `403 NOT ALLOWED - project[${String(input['project'])}] is not app[${app}]` };
    }
    if ('allowDistributionWidePaths' in input) {
        return { http: 403, text: `403 NOT ALLOWED - paths are outside app[${app}]` };
    }
    for (const field of ['key', 'prefix']) {
        const value = input[field];
        if (value !== undefined && !String(value).startsWith(`${derived}/`)) {
            return { http: 403, text: `403 NOT ALLOWED - ${field}[${String(value)}] is outside app[${app}]` };
        }
    }
    return undefined;
};

export const fakeAws = ({
    siteDir,
    deployId = 'hello-app',
    installers = ['dev-eureka-deploy-api'],
    taken = false,
    toolAnswer = () => undefined,
}: FakeAwsOptions): FakeAws => {
    const calls: FakeCall[] = [];
    let index: Buffer | undefined;
    const sent: string[] = [];
    const ok = (output: Record<string, unknown> = {}): Response =>
        json({ status: 'succeeded', verified: true, output });
    const fetch: FetchLike = async (url, init = {}) => {
        const u = new URL(url);
        const headers = (init.headers ?? {}) as Record<string, string>;
        const body = typeof init.body === 'string' ? init.body : undefined;
        calls.push({
            method: init.method ?? 'GET',
            url,
            signed: typeof headers['authorization'] === 'string',
            ...(body !== undefined ? { body } : {}),
        });
        if (u.host === 'sts.ap-northeast-2.amazonaws.com') {
            return xml(
                `<GetCallerIdentityResponse><GetCallerIdentityResult><Account>${FAKE_ACCOUNT}</Account></GetCallerIdentityResult></GetCallerIdentityResponse>`
            );
        }
        if (u.host === 'apigateway.ap-northeast-2.amazonaws.com') {
            return json({ item: installers.map((name, i) => ({ id: i ? `${FAKE_API_ID}${i}` : FAKE_API_ID, name })) });
        }
        if (u.host === 'cloudfront.amazonaws.com') {
            return xml(u.pathname.endsWith('/tagging') ? TAGS : DISTRIBUTIONS);
        }
        if (u.host === `${FAKE_API_ID}.execute-api.ap-northeast-2.amazonaws.com`) {
            if (u.pathname === '/dev/tools') {
                return json({ list: SITE_TOOLS.map(t => ({ tool: t.split('@')[0], version: t.split('@')[1] })) });
            }
            const parts = u.pathname.replace('/dev/tools/', '').split('/');
            if (parts.length !== 2) {
                return new Response('403 NOT ALLOWED - a cloud key must call POST /tools/{app}/{tool}', {
                    status: 403,
                });
            }
            const app = decodeURIComponent(parts[0] ?? '');
            const tool = decodeURIComponent(parts[1] ?? '');
            sent.push(tool);
            const special = toolAnswer(tool);
            if (special) return json(special.body, special.http);
            const input = JSON.parse(body ?? '{}') as Record<string, unknown>;
            const refused = appRouteRefusal(app, tool, input, deployId);
            if (refused) return new Response(refused.text, { status: refused.http });
            if (tool === 'lemon.deploy.resolve-names@1') return ok({ short: 'hello', deployId });
            if (tool === 'lemon.deploy.begin@1') return ok({ deployId: 'round-1' });
            if (tool === 'aws.s3.put-object@1') {
                index = Buffer.from(String((input['body'] as { base64?: string }).base64), 'base64');
                return ok();
            }
            if (tool === 'aws.cloudfront.create-invalidation@1') {
                return json({ status: 'accepted', verified: false, output: { resource: 'I2EXAMPLE' } });
            }
            return ok();
        }
        if (u.host === FAKE_DOMAIN) {
            const prefix = `/${deployId}/dev/ap-northeast-2/`;
            if (!u.pathname.startsWith(prefix)) return new Response('', { status: 404 });
            const rest = u.pathname.slice(prefix.length);
            if (rest === '' || rest === 'index.html') {
                if (index) return new Response(new Uint8Array(index), { status: 200 });
                return taken
                    ? new Response('<html>someone else</html>', { status: 200 })
                    : new Response('', { status: 403 });
            }
            if (!index) return new Response('', { status: 403 });
            try {
                return new Response(new Uint8Array(readFileSync(join(siteDir, rest))), { status: 200 });
            } catch {
                return new Response('', { status: 404 });
            }
        }
        return new Response('', { status: 599 });
    };
    return { fetch, calls, tools: () => [...sent] };
};
