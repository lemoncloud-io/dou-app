import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const store = new Map();
globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
};

const { STEPS, deployParams, isOpen, runToShow, stepStates } = await import('../ui/studio/tabs/deploy.js');
const { errorCode, miniApp, readDraft, saveDraft } = await import('../ui/studio/tabs/deployDraft.js');
const { expiryText, grantRows } = await import('../ui/studio/tabs/keys.js');

beforeEach(() => store.clear());

test('steps follow the engine run', () => {
    assert.deepEqual(STEPS, ['input', 'pack', 'credentials', 'find', 'check', 'upload']);
    assert.ok(stepStates(null).every(s => s.state === 'todo'));
    assert.deepEqual(
        stepStates({ state: 'running', step: 'find' }).map(s => s.state),
        ['done', 'done', 'done', 'now', 'todo', 'todo']
    );
    assert.deepEqual(
        stepStates({ state: 'failed', step: 'credentials' }).map(s => s.state),
        ['done', 'done', 'failed', 'todo', 'todo', 'todo']
    );
    assert.ok(stepStates({ state: 'completed', step: 'upload' }).every(s => s.state === 'done'));
    assert.equal(isOpen({ state: 'running' }), true);
    assert.equal(isOpen({ state: 'unknown' }), false);
});

test('the tab follows the run it started, else a run still open after a reload', () => {
    const runs = [
        { id: 'b', state: 'failed' },
        { id: 'a', state: 'running' },
    ];
    assert.equal(runToShow('c', runs), 'c');
    assert.equal(runToShow(null, runs), 'a');
    assert.equal(runToShow(undefined, [{ id: 'b', state: 'failed' }]), null);
});

test('a deploy needs a folder, a project and a profile, and always names the stage', () => {
    const draft = { folder: ' /w/app/dist ', project: '', awsProfile: '', stage: 'dev' };
    assert.deepEqual(deployParams(draft), { missing: 'project' });
    assert.deepEqual(deployParams({ ...draft, project: 'hello' }), { missing: 'awsProfile' });
    assert.deepEqual(deployParams({ ...draft, folder: '' }), { missing: 'folder' });
    assert.deepEqual(deployParams({ ...draft, project: 'hello', awsProfile: 'dou-prod-1' }, { replace: true }), {
        params: { folder: '/w/app/dist', project: 'hello', awsProfile: 'dou-prod-1', stage: 'dev', replace: true },
    });
});

test('the draft is kept per profile and the stage falls back to dev', () => {
    assert.equal(readDraft('a').stage, 'dev');
    saveDraft('a', { awsProfile: 'dou-prod-1', stage: 'prod' });
    assert.deepEqual(readDraft('a'), {
        cloudId: '',
        grantId: '',
        awsProfile: 'dou-prod-1',
        folder: '',
        project: '',
        stage: 'prod',
    });
    assert.equal(readDraft('b').awsProfile, '');
    store.set('dou-studio-deploy:c', JSON.stringify({ stage: 'staging' }));
    assert.equal(readDraft('c').stage, 'dev');
    store.set('dou-studio-deploy:d', '{broken');
    assert.equal(readDraft('d').stage, 'dev');
});

test('the tabs call only the Studio mini-app command', async () => {
    const calls = [];
    await miniApp((name, args) => calls.push([name, args]), 'dou/mini-app/deploys', { limit: 5 });
    assert.deepEqual(calls, [['agent_mini_app', { method: 'dou/mini-app/deploys', params: { limit: 5 } }]]);
    assert.equal(errorCode('busy: Deploy run x is still running.'), 'busy');
    assert.equal(errorCode(new Error('no code here')), null);
});

test('grants are listed per cloud without key values', () => {
    const rows = grantRows({
        clouds: [
            {
                cloudId: '1000001',
                name: 'Shop',
                enabled: true,
                grants: [
                    {
                        id: 'g1',
                        name: null,
                        status: 'active',
                        expiresAt: '2030-01-01T00:00:00.000Z',
                        canCreateApps: true,
                        apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
                    },
                    { id: 'g2', name: 'old', status: 'revoked', apps: [] },
                ],
            },
            { cloudId: '1000002', name: null, error: 'forbidden' },
        ],
    });
    assert.deepEqual(rows[0].grants[0], {
        id: 'g1',
        name: 'g1',
        status: 'active',
        active: true,
        expiresAt: '2030-01-01T00:00:00.000Z',
        canCreateApps: true,
        apps: [{ app: 'my-shop', perms: ['read', 'edit'] }],
    });
    assert.equal(rows[0].grants[1].active, false);
    assert.deepEqual(rows[1], { cloudId: '1000002', name: '1000002', enabled: false, error: 'forbidden', grants: [] });
    const T = { expires: 'Expires', expired: 'Expired', noExpiry: 'No expiry' };
    assert.equal(expiryText(T, null), 'No expiry');
    assert.equal(expiryText(T, '2020-01-01T00:00:00Z', Date.parse('2026-01-01')), 'Expired');
    assert.match(expiryText(T, '2030-01-01T00:00:00Z', Date.parse('2026-01-01')), /^Expires /);
});
