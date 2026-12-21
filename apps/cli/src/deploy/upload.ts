import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import {
    END_RESERVE_MS,
    TOOL,
    asReadFailure,
    callTool,
    passed,
    readFailed,
    requestMs,
    timeLeft,
    timeoutSignal,
    unknownOutcome,
} from './aws';
import type { DeployContext, SharedSite, ToolResult } from './aws';
import { DeployError, STOP, inputError } from './errors';
import type { Artifact } from './pack';
import { sha256Hex } from './sigv4';

export const RECEIPTS_FOLDER = '.dou-deploy';
const OBJECT_KEY = 'index.html';
const DEPLOY_ID_RE = /^[a-z0-9][a-z0-9-]{1,38}$/;

export interface ReceiptStep {
    tool: string;
    state: 'sending' | 'done' | 'waiting' | 'failed';
    endStatus?: string;
    http?: number;
    status?: string;
    verified?: boolean;
    ms?: number;
    resource?: string;
    waitedMs?: number;
}

export interface Receipt {
    schemaVersion: 1;
    status: 'unknown' | 'completed' | 'aborted';
    startedAt: string;
    finishedAt: string | null;
    project: string;
    stage: string;
    region: string;
    account: string;
    profile: string;
    target: string;
    file: { bytes: number; sha256: string };
    artifact: { sha256: string; files: number; bytes: number };
    deployId: string | null;
    site: (SharedSite & { folder: string }) | null;
    steps: ReceiptStep[];
    url: string | null;
    reason?: string;
}

export interface UploadInput {
    endpoint: string;
    account: string;
    site: SharedSite;
    siteDir: string;
    workDir: string;
    project: string;
    stage: string;
    artifact: Artifact;
    resume?: string;
    replace?: boolean;
}

export interface Deployed {
    status: 'completed';
    url: string;
    deployId: string;
    receipt: string;
}

const NEXT = {
    forbidden: `this access key may not call the installer.\n${STOP} the access key lacks permission to call the deploy installer; the cloud owner must grant it.`,
    'no-state-store': `the installer has no deploy state store.\n${STOP} the deploy installer cannot record deploys; the cloud owner must configure its state store.`,
    locked: 'another round holds this project and stage.\nWait for it to end or expire, then deploy again.',
    'stage-rejected': `the installer does not accept this stage.\n${STOP} the deploy installer refused this stage, so nothing was deployed.`,
    'begin-failed': `opening the deploy round failed.\n${STOP} the deploy could not start; the receipt under ${RECEIPTS_FOLDER}/ names the failed step.`,
    'site-refused': `the installer refused to write to the shared site.\n${STOP} the deploy installer refused to write to the shared site (it is not marked as managed, or a limit was hit), so the mini app was not deployed.`,
    'invalidation-timeout': `the site address did not serve the new files in time; the round was closed.\n${STOP} the files were uploaded but the site address does not show them yet; it may show once the cache invalidation finishes, and deploying again later is safe.`,
    'tool-failed': `the step failed.\n${STOP} the deploy failed at this step and was closed; the receipt under ${RECEIPTS_FOLDER}/ names the failed step.`,
} as const;

type Reason = keyof typeof NEXT;

const isReason = (value: unknown): value is Reason => typeof value === 'string' && value in NEXT;

const fail = (tool: string, reason: Reason): DeployError =>
    new DeployError(1, 'upload', reason, `${tool}: ${NEXT[reason]}`);

const INSTALLER_ERROR_RE = /^(\d{3}) [A-Z][A-Z ]*/;

export const failReason = (tool: string, res: ToolResult): Reason => {
    const answered = res.status !== undefined;
    const installer = !answered && res.error?.from === 'installer';
    if (!answered && !installer && res.http === 403) return 'forbidden';
    const message = res.error?.message ?? '';
    const code = installer
        ? res.http
        : res.status === 'failed'
          ? Number(INSTALLER_ERROR_RE.exec(message)?.[1])
          : undefined;
    if (tool === TOOL.begin) {
        if (code === 503) return 'no-state-store';
        if (code === 409) return 'locked';
        if (code === 400 && /stage/.test(message)) return 'stage-rejected';
        return 'begin-failed';
    }
    if (code === 403 && ([TOOL.put, TOOL.sync, TOOL.invalidation] as string[]).includes(tool)) return 'site-refused';
    return 'tool-failed';
};

export const folderFor = (deployId: string, stage: string, region: string): string => `${deployId}/${stage}/${region}`;

export const siteUrlFor = (site: Pick<SharedSite, 'domain'>, folder: string): string =>
    `https://${site.domain}/${folder}/`;

const runStamp = (d: Date): string => d.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');

const makeRunDir = async (base: string, n = 1): Promise<string> => {
    const dir = n === 1 ? base : `${base}-${n}`;
    try {
        await mkdir(dir);
        return dir;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return makeRunDir(base, n + 1);
        throw error;
    }
};

const sleep = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

const readJson = async (file: string): Promise<Record<string, unknown> | undefined> => {
    try {
        const value: unknown = JSON.parse(await readFile(file, 'utf8'));
        return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

export const readReceipts = async (workDir: string): Promise<(Record<string, unknown> | undefined)[]> => {
    const dir = join(workDir, RECEIPTS_FOLDER);
    const runs = (await readdir(dir).catch(() => [] as string[]))
        .filter(n => n.startsWith('run-'))
        .sort()
        .reverse();
    return Promise.all(runs.map(n => readJson(join(dir, n, 'receipt.json'))));
};

const isInside = (folder: string, file: string): boolean => {
    const rel = relative(folder, file);
    return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
};

const readResume = async (
    file: string,
    want: { receipts: string; project: string; stage: string; region: string; account: string; sha256: string }
): Promise<Receipt> => {
    if (!isInside(want.receipts, file)) {
        throw inputError(
            'bad-input',
            `receipt ${file} is not under ${want.receipts}.\nPass the receipt.json of the run to resume, from the ${RECEIPTS_FOLDER}/ folder next to the site folder.`
        );
    }
    const r = await readJson(file);
    if (!r) {
        throw inputError('bad-input', `cannot read receipt ${file}.\nPass the receipt.json path of the run to resume.`);
    }
    if (r['status'] !== 'unknown') {
        throw inputError(
            'bad-input',
            `receipt ${file} is ${String(r['status'])}; only a run that ended unknown can be resumed.\nDeploy again without --resume.`
        );
    }
    const file2 = r['file'] as { sha256?: unknown } | undefined;
    if (
        r['project'] !== want.project ||
        r['stage'] !== want.stage ||
        r['region'] !== want.region ||
        r['account'] !== want.account ||
        file2?.sha256 !== want.sha256
    ) {
        throw inputError(
            'bad-input',
            `receipt ${file} is for another project, stage, region, account or build.\nResume with the same folder, project, stage, region and access key as that run.`
        );
    }
    const site = r['site'] as { folder?: unknown } | null | undefined;
    if (typeof site?.folder !== 'string') {
        throw inputError('bad-input', `receipt ${file} has no shared-site folder.\nDeploy again without --resume.`);
    }
    return { ...(r as unknown as Receipt), finishedAt: null };
};

const fetchSite = (ctx: DeployContext, url: string, reserveMs = 0): Promise<{ http: number; body?: Buffer }> =>
    ctx
        .fetch(url, { signal: timeoutSignal(requestMs(ctx, reserveMs)) })
        .then(async x =>
            x.status === 200 ? { http: 200, body: Buffer.from(await x.arrayBuffer()) } : { http: x.status }
        )
        .catch(() => ({ http: 0 }));

export const uploadSite = async (ctx: DeployContext, a: UploadInput): Promise<Deployed> => {
    const { artifact } = a;
    const html = artifact.index;
    const { waitMs, pollMs } = ctx;
    const resumeFile = a.resume ? resolve(a.workDir, a.resume) : undefined;
    const prior = resumeFile
        ? await readResume(resumeFile, {
              receipts: join(a.workDir, RECEIPTS_FOLDER),
              project: a.project,
              stage: a.stage,
              region: ctx.region,
              account: a.account,
              sha256: artifact.sha256,
          })
        : undefined;
    const startedAt = new Date();
    const receiptFile =
        resumeFile ??
        join(
            await mkdir(join(a.workDir, RECEIPTS_FOLDER), { recursive: true }).then(() =>
                makeRunDir(join(a.workDir, RECEIPTS_FOLDER, `run-${runStamp(startedAt)}`))
            ),
            'receipt.json'
        );
    const target = relative(a.workDir, a.siteDir) || '.';
    const r: Receipt = prior ?? {
        schemaVersion: 1,
        status: 'unknown',
        startedAt: startedAt.toISOString(),
        finishedAt: null,
        project: a.project,
        stage: a.stage,
        region: ctx.region,
        account: a.account,
        profile: ctx.profile,
        target,
        file: { bytes: artifact.zip.length, sha256: artifact.sha256 },
        artifact: { sha256: artifact.sha256, files: artifact.files, bytes: artifact.bytes },
        deployId: null,
        site: null,
        steps: [],
        url: null,
    };
    const save = (): Promise<void> => writeFile(receiptFile, `${JSON.stringify(r, null, 2)}\n`, { mode: 0o600 });
    const isDone = (tool: string): boolean => r.steps.some(s => s.tool === tool && s.state === 'done');

    const send = async (
        tool: string,
        input: Record<string, unknown>,
        { deployId, resend }: { deployId?: string; resend?: boolean } = {}
    ): Promise<ToolResult> => {
        const open = r.steps.find(s => s.tool === tool && s.state !== 'done');
        const entry: ReceiptStep = open ?? { tool, state: 'sending' };
        if (!open) r.steps.push(entry);
        entry.state = 'sending';
        if (tool === TOOL.end) entry.endStatus = String(input['status']);
        delete entry.http;
        delete entry.status;
        delete entry.verified;
        delete entry.ms;
        await save();
        const t0 = Date.now();
        const once = (): Promise<ToolResult> =>
            callTool(ctx, a.endpoint, a.project, tool, input, deployId ? { deployId } : {});
        const first = await once();
        const res =
            resend && first.status === undefined && first.error?.from === 'installer' && first.http >= 500
                ? await once()
                : first;
        const resource = res.output?.['resource'];
        const waiting = res.status === 'accepted' && typeof resource === 'string';
        entry.state = passed(res) ? 'done' : waiting ? 'waiting' : 'failed';
        entry.http = res.http;
        if (res.status !== undefined) entry.status = res.status;
        if (res.verified !== undefined) entry.verified = res.verified;
        entry.ms = Date.now() - t0;
        if (waiting) {
            entry.resource = resource;
            entry.waitedMs = 0;
        }
        await save();
        return res;
    };

    const abort = async (deployId: string, err: DeployError): Promise<never> => {
        r.reason = err.reason;
        const res = await send(TOOL.end, { deployId, status: 'aborted' }).catch(() => undefined);
        if (!res || !passed(res)) throw unknownOutcome(TOOL.end, 'closing the round as aborted failed');
        throw err;
    };

    const checkNameFree = async (url: string): Promise<void> => {
        const { http } = await fetchSite(ctx, url);
        if (http === 403 || http === 404) return;
        if (http !== 200) {
            throw new DeployError(
                1,
                'upload',
                'site-unreachable',
                `site GET: ${url} ${http ? `answered HTTP ${http}` : 'did not answer'}; nothing was uploaded.\n${STOP} the site address could not be checked, so nothing was uploaded.`
            );
        }
        const mine = (await readReceipts(a.workDir)).some(x => {
            const steps = x?.['steps'];
            const site = x?.['site'] as { bucket?: unknown } | null | undefined;
            return (
                x?.['project'] === a.project &&
                x['stage'] === a.stage &&
                x['region'] === ctx.region &&
                x['target'] === r.target &&
                x['account'] === a.account &&
                site?.bucket === a.site.bucket &&
                Array.isArray(steps) &&
                steps.some(
                    (s: { tool?: unknown; state?: unknown }) =>
                        (s?.tool === TOOL.put || s?.tool === TOOL.sync) && s.state === 'done'
                )
            );
        });
        if (mine) return;
        throw inputError(
            'name-taken',
            `a page already exists at ${url} under the project name ${a.project}.\nAsk the user: replace that page, or use another project name. To replace it, deploy again with replace.`
        );
    };

    const deploy = async (): Promise<void> => {
        if (!prior) {
            const names = await send(TOOL.names, { project: a.project }).catch(asReadFailure('upload', TOOL.names));
            const id = names.output?.['deployId'];
            if (!passed(names) || typeof id !== 'string' || !DEPLOY_ID_RE.test(id)) {
                throw readFailed('upload', TOOL.names, names.http);
            }
            const folder = folderFor(id, a.stage, ctx.region);
            r.site = { ...a.site, folder };
            await save();
            if (!a.replace) await checkNameFree(siteUrlFor(r.site, folder));
            const opened = await send(TOOL.begin, { project: a.project, stage: a.stage });
            if (!passed(opened)) throw fail(TOOL.begin, failReason(TOOL.begin, opened));
            const opened2 = opened.output?.['deployId'];
            if (typeof opened2 !== 'string' || !opened2) {
                throw unknownOutcome(TOOL.begin, 'begin succeeded without a deployId');
            }
            r.deployId = opened2;
            await save();
        }
        if (!r.deployId || !r.site) {
            throw new DeployError(
                3,
                'upload',
                'unknown-outcome',
                `${TOOL.begin} got no answer, so the deployId is unknown and the run cannot be resumed.\nDo not deploy again now; wait for the round to expire or ask the cloud owner.`
            );
        }
        const deployId = r.deployId;
        const pendingEnd = r.steps.find(s => s.tool === TOOL.end && s.state !== 'done');
        if (prior && pendingEnd?.endStatus === 'aborted') {
            return abort(deployId, fail('resumed run', isReason(r.reason) ? r.reason : 'tool-failed'));
        }
        const site = r.site;
        const url = siteUrlFor(site, site.folder);

        if (!isDone(TOOL.sync)) {
            const sync = await send(
                TOOL.sync,
                {
                    bucket: site.bucket,
                    prefix: `${site.folder}/`,
                    archive: { base64: artifact.zip.toString('base64'), sha256: artifact.sha256 },
                    root: '',
                    keepExtra: true,
                },
                { deployId, resend: true }
            );
            if (!passed(sync)) await abort(deployId, fail(TOOL.sync, failReason(TOOL.sync, sync)));
        }
        if (!isDone(TOOL.put)) {
            const put = await send(
                TOOL.put,
                {
                    bucket: site.bucket,
                    key: `${site.folder}/${OBJECT_KEY}`,
                    contentType: 'text/html; charset=utf-8',
                    cacheControl: 'no-store',
                    body: { base64: html.toString('base64'), sha256: sha256Hex(html) },
                },
                { deployId, resend: true }
            );
            if (!passed(put)) await abort(deployId, fail(TOOL.put, failReason(TOOL.put, put)));
        }

        const sentStep = (): ReceiptStep | undefined =>
            r.steps.find(s => s.tool === TOOL.invalidation && (s.state === 'waiting' || s.state === 'done'));
        const resumedWait = !!sentStep();
        if (!resumedWait) {
            const started = await send(
                TOOL.invalidation,
                { distributionId: site.distributionId, project: a.project, paths: [`/${site.folder}/*`] },
                { deployId }
            );
            if (!sentStep()) await abort(deployId, fail(TOOL.invalidation, failReason(TOOL.invalidation, started)));
        }
        const inv = sentStep();
        if (!inv) throw unknownOutcome(TOOL.invalidation, 'the invalidation step is missing');
        const expected = [
            { url, sha256: sha256Hex(html) },
            ...artifact.refs.map(x => ({ url: `${url}${x.path}`, sha256: x.sha256 })),
        ];

        const waitServed = (): Promise<'serves' | 'other' | 'no-answer'> => {
            const start = Date.now();
            const base = inv.waitedMs ?? 0;
            const served = inv.state === 'done' && Number.isFinite(inv.waitedMs);
            const poll = async (answered: boolean): Promise<'serves' | 'other' | 'no-answer'> => {
                if (timeLeft(ctx) <= END_RESERVE_MS) return answered ? 'other' : 'no-answer';
                const got = await Promise.all(expected.map(x => fetchSite(ctx, x.url, END_RESERVE_MS)));
                const elapsed = Date.now() - start;
                const serves = got.every((g, i) => !!g.body && sha256Hex(g.body) === expected[i]?.sha256);
                if (!served) inv.waitedMs = base + elapsed;
                if (serves) inv.state = 'done';
                await save();
                if (serves) return 'serves';
                const seen = answered || got.some(g => g.http > 0);
                if (elapsed >= waitMs) return seen ? 'other' : 'no-answer';
                await sleep(Math.max(0, Math.min(pollMs, waitMs - elapsed, timeLeft(ctx) - END_RESERVE_MS)));
                return poll(seen);
            };
            return poll(false);
        };
        const seen = await waitServed();
        if (seen === 'no-answer') {
            throw new DeployError(
                3,
                'upload',
                'unknown-outcome',
                `site GET: ${url} gave no answer before the time limit; the outcome is unknown.`
            );
        }
        if (seen === 'other' && resumedWait) await abort(deployId, fail('site GET', 'invalidation-timeout'));
        if (seen === 'other') {
            throw new DeployError(
                3,
                'upload',
                'invalidation-running',
                `site GET: ${url} does not serve the new files yet after ${Math.round((inv.waitedMs ?? 0) / 1000)} s of waiting; the files are uploaded and the cache invalidation was sent.`
            );
        }
        const closed = await send(TOOL.end, { deployId, status: 'completed' });
        if (!passed(closed)) throw unknownOutcome(TOOL.end, 'closing the round as completed did not succeed');
        r.url = url;
    };

    await save();
    try {
        await deploy();
        r.status = 'completed';
        r.finishedAt = new Date().toISOString();
        await save();
        return { status: 'completed', url: r.url ?? '', deployId: r.deployId ?? '', receipt: receiptFile };
    } catch (caught) {
        const e =
            caught instanceof DeployError
                ? caught
                : new DeployError(3, 'upload', 'unknown-outcome', 'unexpected error; the outcome is unknown.');
        r.status = e.code !== 3 ? 'aborted' : 'unknown';
        r.finishedAt = new Date().toISOString();
        await save();
        if (!(e.code === 3 && r.deployId)) throw e;
        throw new DeployError(
            3,
            e.stage,
            e.reason,
            `${e.message.split('\n')[0]}\nDo not deploy again from scratch. Resume the same round once with the same folder, project and stage and resume ${receiptFile}.`
        );
    }
};
