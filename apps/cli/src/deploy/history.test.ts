import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DeployError } from './errors';
import { HISTORY_FILE, createDeployHistory, findReceipt, readReceiptSummary } from './history';

describe('deploy history', () => {
    let dir: string;
    let ids: number;
    const make = (limit?: number) =>
        createDeployHistory({
            dir: join(dir, 'profile'),
            now: () => new Date('2026-12-21T00:00:00Z'),
            newId: () => `run-${(ids += 1)}`,
            ...(limit ? { limit } : {}),
        });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dou-deploy-history-'));
        ids = 0;
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('saves runs newest first in a 0600 file and keeps at most the limit', async () => {
        const history = make(2);
        for (const project of ['a1', 'b2', 'c3']) history.start('person', { folder: join(dir, 'site'), project });
        await history.saved();
        expect(history.list().map(r => r.project)).toEqual(['c3', 'b2']);
        expect(history.list({ project: 'b2' }).map(r => r.id)).toEqual(['run-2']);
        const file = join(dir, 'profile', HISTORY_FILE);
        expect(statSync(file).mode & 0o777).toBe(0o600);
        expect(JSON.parse(readFileSync(file, 'utf8')).runs).toHaveLength(2);
    });

    it('reads a run the engine left running as unknown', async () => {
        const history = make();
        history.start('agent', { folder: join(dir, 'site'), project: 'hello' });
        await history.saved();
        expect(make().latest()).toMatchObject({ state: 'unknown', reason: 'engine-stopped', by: 'agent' });
    });

    it('records a stop with its reason, stage and the receipt the run wrote', async () => {
        const site = join(dir, 'app', 'dist');
        const runDir = join(dir, 'app', '.dou-deploy', 'run-20261221-000001');
        mkdirSync(runDir, { recursive: true });
        const receipt = {
            status: 'aborted',
            startedAt: '2026-12-21T00:00:01Z',
            project: 'hello',
            account: '123456789012',
            steps: [{ tool: 'lemon.deploy.begin@1', state: 'failed', http: 409, ms: 12 }],
            reason: 'locked',
        };
        writeFileSync(join(runDir, 'receipt.json'), JSON.stringify(receipt));
        const history = make();
        const run = history.start('person', { folder: site, project: 'hello' });
        history.step(run.id, 'upload');
        const done = await history.finish(run.id, {
            error: new DeployError(1, 'upload', 'locked', 'another round holds this project and stage.\nWait.'),
        });
        expect(done).toMatchObject({
            state: 'failed',
            step: 'upload',
            reason: 'locked',
            message: 'another round holds this project and stage.',
            receipt: join(runDir, 'receipt.json'),
        });
        const summary = await readReceiptSummary(join(runDir, 'receipt.json'));
        expect(summary).toMatchObject({ status: 'aborted', reason: 'locked', steps: [{ http: 409 }] });
        expect(JSON.stringify(summary)).not.toContain('123456789012');
        await expect(findReceipt({ folder: site, project: 'other', startedAt: run.startedAt })).resolves.toBeNull();
    });

    it('marks an unknown outcome as unknown', async () => {
        const history = make();
        const run = history.start('person', { folder: join(dir, 'site') });
        const done = await history.finish(run.id, {
            error: new DeployError(3, 'upload', 'unknown-outcome', 'unknown'),
        });
        expect(done.state).toBe('unknown');
    });
});
