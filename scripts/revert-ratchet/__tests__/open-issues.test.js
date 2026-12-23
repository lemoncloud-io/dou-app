const test = require('node:test');
const assert = require('node:assert/strict');
const { openIssues } = require('../open-issues');

const REPO = 'o/r';
const pull = fields => ({ title: 'x', body: '', merged_at: '2026-12-01', base: { ref: 'develop' }, ...fields });

const run = async ({ commits, pulls, message = '', byNumber = {}, messages = {}, issues = [], merged = [] }) => {
    const created = [];
    const lookups = [];
    let waits = 0;
    const gh = (args, input) => {
        const [command, action] = args;
        const target = command === 'api' ? args.find(arg => arg.startsWith('repos/')) : '';
        const sha = /commits\/(\w+)\/pulls/.exec(target)?.[1];
        if (sha) {
            lookups.push(sha);
            const answer = pulls[sha] ?? [];
            return JSON.stringify(typeof answer === 'function' ? answer(waits) : answer);
        }
        const single = /pulls\/(\d+)$/.exec(target)?.[1];
        if (single) return JSON.stringify(byNumber[single]);
        const commitsOf = /pulls\/(\d+)\/commits/.exec(target)?.[1];
        if (commitsOf) return (messages[commitsOf] ?? []).map(message => `${JSON.stringify(message)}\n`).join('');
        if (command === 'label') throw new Error('already exists');
        if (command === 'issue' && action === 'list') return JSON.stringify(issues.map(title => ({ title })));
        if (command === 'pr' && action === 'list') return JSON.stringify(merged);
        if (command === 'pr' && action === 'view') {
            return JSON.stringify({ number: Number(args[2]), title: 'original', files: [{ path: 'apps/web/a.ts' }] });
        }
        if (command === 'issue' && action === 'create') {
            created.push({ title: args[args.indexOf('--title') + 1], body: input });
            return 'https://issue\n';
        }
        throw new Error(`unexpected gh ${args.join(' ')}`);
    };
    const event = { after: commits.at(-1), commits: commits.map(id => ({ id })), head_commit: { message } };
    const wait = async () => void (waits += 1);
    const error = await openIssues({ event, repo: REPO, gh, wait, log: () => undefined }).then(
        () => null,
        caught => caught.message
    );
    return { created, lookups, waits, error };
};

test('a merged revert opens one issue, however many of its commits were pushed', async () => {
    const revert = pull({ number: 9, title: 'Revert "a"', body: 'Reverts o/r#5' });
    const { created } = await run({ commits: ['c1', 'c2', 'm1'], pulls: { c1: [revert], c2: [revert], m1: [revert] } });
    assert.deepEqual(
        created.map(issue => issue.title),
        ['Ratchet: catch what #5 needed reverting (reverted in #9)']
    );
    assert.match(created[0].body, /#9 reverted #5 \(`original`\)/);
    assert.match(created[0].body, /`apps\/web\/a\.ts`/);
});

test('other titles, other bases, unmerged pull requests and direct pushes open nothing', async () => {
    const pulls = {
        c1: [pull({ number: 1, title: '[Web] Revert x' }), pull({ number: 2, title: 'Revert x', merged_at: null })],
        m1: [pull({ number: 3, title: 'Revert x', base: { ref: 'main' } })],
    };
    assert.deepEqual((await run({ commits: ['c1', 'm1'], pulls })).created, []);
    assert.deepEqual((await run({ commits: ['d1'], pulls: {} })).created, []);
});

test('an existing issue for the same revert, and only that one, stops a second', async () => {
    const setup = issues => ({ commits: ['m1'], pulls: { m1: [pull({ number: 12, title: 'revert x' })] }, issues });
    const title = number => `Ratchet: catch what #5 needed reverting (reverted in #${number})`;
    assert.equal((await run(setup([title(12)]))).created.length, 0);
    assert.equal((await run(setup([title(123), title(1)]))).created.length, 1);
});

test('the original is found from a reverted commit, then from the quoted title, or left unknown', async () => {
    const revert = pull({ number: 9, title: 'Revert "a title"' });
    const pulls = { m1: [revert], abcdef1: [revert, pull({ number: 4 })] };
    const bySha = await run({ commits: ['m1'], pulls, messages: { 9: ['x\n\nThis reverts commit abcdef1.'] } });
    assert.match(bySha.created[0].title, /what #4 needed/);
    const byTitle = await run({ commits: ['m1'], pulls, merged: [{ number: 6, title: 'a title' }] });
    assert.match(byTitle.created[0].title, /what #6 needed/);
    assert.match((await run({ commits: ['m1'], pulls })).created[0].title, /what #\? needed/);
});

test('waits for GitHub to link the pushed commit to its pull request, but not for ever', async () => {
    const revert = pull({ number: 9, title: 'Revert x' });
    const late = await run({ commits: ['m1'], pulls: { m1: waits => (waits < 2 ? [] : [revert]) } });
    assert.equal(late.created.length, 1);
    assert.equal(late.waits, 2);
    assert.equal((await run({ commits: ['m1'], pulls: {} })).waits, 4);
});

test('a head commit GitHub never linked is found by the number in its message', async () => {
    const byNumber = { 9: pull({ number: 9, title: 'Revert x' }) };
    for (const message of ['Merge pull request #9 from o/b\n\nRevert x', 'Revert x (#9)']) {
        assert.equal((await run({ commits: ['m1'], pulls: {}, byNumber, message })).created.length, 1);
    }
});

test('a failed lookup is tried again, and one that keeps failing does not drop the other reverts', async () => {
    const revert = pull({ number: 9, title: 'Revert x' });
    const fail = () => {
        throw new Error('502');
    };
    const once = await run({ commits: ['m1'], pulls: { m1: waits => (waits < 1 ? fail() : [revert]) } });
    assert.deepEqual([once.created.length, once.error], [1, null]);
    const always = await run({ commits: ['c1', 'm1'], pulls: { c1: fail, m1: [revert] } });
    assert.equal(always.created.length, 1);
    assert.match(always.error, /could not look up the pull requests of c1/);
});
