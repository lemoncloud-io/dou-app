const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const yaml = require('js-yaml');

const { checkRun, countRun, formatCounts, parseArgs, selectScope } = require('./runs');

const RUN = '20260102-0304-channels';
const ROOM = 'web.channels.room';
const PAGE = 'web.help.page';
const SOURCE = 'apps/web/src/app/features/channels/pages/RoomPage.tsx';

const scenario = (id, more = {}) => ({
    id,
    title: 'Something shows on the screen',
    type: 'happy',
    priority: 'P0',
    status: 'ready',
    actors: ['owner'],
    seed: 'chatting',
    steps: [{ actor: 'owner', do: 'open the screen', path: '/' }],
    expect: [{ actor: 'owner', target: { testid: 'composer-input' }, assert: { visible: true } }],
    ...more,
});

const screen = (id, source, scenarios) => ({
    screen: { id, kind: 'overlay', sources: [source] },
    scenarios,
});

let root;

const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
};

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenario-runs-'));
    for (const locale of ['ko', 'en']) write(`apps/web/public/locales/${locale}/translation.json`, '{}');
    const room = screen(ROOM, SOURCE, [
        scenario(`${ROOM}.arrives`, { actors: ['owner', 'member'], seed: 'base' }),
        scenario(`${ROOM}.send`),
        scenario(`${ROOM}.empty`, { seed: 'base', priority: 'P1' }),
        { id: `${ROOM}.later`, title: 'Not written yet', type: 'empty', status: 'draft' },
    ]);
    write('apps/web/scenarios/channels/room.yml', yaml.dump(room));
    write('apps/web/scenarios/help/page.yml', yaml.dump(screen(PAGE, 'apps/web/Help.tsx', [scenario(`${PAGE}.open`)])));
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const listed = options => selectScope(options, { repoRoot: root }).left.map(({ id }) => id);

const pass = id => ({
    id,
    verdict: 'pass',
    flaky: false,
    expect: [{ ok: true, actual: { visible: true } }],
    duration_s: 9,
});

const fail = id => ({
    id,
    verdict: 'fail',
    flaky: false,
    note: 'The composer is not drawn',
    expect: [{ ok: false, actual: { error: 'not_found' } }],
    duration_s: 12,
});

const record = results => ({
    format: 1,
    run: RUN,
    app: { commit: '16f19904d', address: 'http://localhost:5023' },
    studio: '0.8.0',
    stage: 'prod',
    server: 'local',
    seeds: ['chatting'],
    device: 'iphone-15',
    language: 'ko',
    started: '2026-01-02T03:04:05+09:00',
    ended: '2026-01-02T03:10:00+09:00',
    scope: { request: 'channels', ids: [`${ROOM}.send`, `${ROOM}.empty`, `${ROOM}.arrives`] },
    results,
});

const save = (summary, run = RUN) => {
    write(`runs/${run}/summary.json`, JSON.stringify(summary));
    return path.join(root, 'runs', run);
};

const evidence = id =>
    ['query.json', 'expect.json', 'screen.png'].map(kind => write(`runs/${RUN}/${id}/owner-${kind}`, ''));

const problemsOf = summary => checkRun(save(summary), { repoRoot: root }).problems;

function assertProblem(problems, pattern) {
    assert.ok(
        problems.some(problem => pattern.test(problem)),
        `expected ${pattern} in:\n${problems.join('\n')}`
    );
}

test('a scope is a feature, a screen, an id or everything, and holds ready scenarios only', () => {
    assert.deepEqual(listed({ names: ['help'] }), [`${PAGE}.open`]);
    assert.deepEqual(listed({ names: [`${ROOM}.send`, PAGE] }), [`${ROOM}.send`, `${PAGE}.open`]);
    assert.equal(listed({ names: ['all'] }).length, 4);
    assert.equal(selectScope({ names: [ROOM] }, { repoRoot: root }).notReady, 1);
    assert.throws(() => listed({ names: ['chanels'] }), /nothing in the book is "chanels"/);
});

test('single-actor scenarios come first, grouped by seed', () => {
    assert.deepEqual(listed({ names: ['channels'] }), [`${ROOM}.empty`, `${ROOM}.send`, `${ROOM}.arrives`]);
});

test('priority and changed files narrow the scope', () => {
    assert.deepEqual(listed({ names: ['channels'], priorities: ['P1'] }), [`${ROOM}.empty`]);
    assert.equal(listed({ changed: [SOURCE] }).length, 3);
    assert.deepEqual(listed({ changed: ['apps/web/Other.tsx'] }), []);
    assert.equal(listed({ changed: ['apps/web/scenarios/channels/room.yml'] }).length, 3);
});

test('a skipped scenario and an unproven pass are still left to judge', () => {
    const skipped = { ...pass(`${ROOM}.empty`), verdict: 'skipped', note: 'needs a person', expect: [] };
    const dir = save(record([fail(`${ROOM}.send`), skipped, { ...pass(`${ROOM}.arrives`), expect: [] }]));
    assert.deepEqual(listed({ names: [ROOM], leftBy: [dir] }), [`${ROOM}.empty`, `${ROOM}.arrives`]);
    assert.equal(selectScope({ names: [ROOM], leftBy: [dir] }, { repoRoot: root }).judged, 1);
    const broken = save({ results: [] }, 'old');
    assert.throws(() => listed({ names: [ROOM], leftBy: [broken] }), /not a valid record/);
});

test('a complete record passes', () => {
    evidence(`${ROOM}.send`);
    assert.deepEqual(problemsOf(record([fail(`${ROOM}.send`), pass(`${ROOM}.empty`)])), []);
});

test('the schema ties blocked_by, note and flaky to the verdict', () => {
    const id = `${ROOM}.send`;
    assertProblem(problemsOf(record([{ ...pass(id), blocked_by: 'env' }])), /^schema: \/results\/0 /);
    assertProblem(problemsOf(record([{ ...pass(id), verdict: 'blocked', note: 'no seed' }])), /blocked_by/);
    assertProblem(problemsOf(record([{ ...pass(id), verdict: 'skipped' }])), /note/);
    assertProblem(problemsOf(record([{ ...pass(id), flaky: true }])), /verdict/);
    assertProblem(problemsOf({ ...record([]), format: 2 }), /\/format/);
});

test('a double count, a stray id and an unproven pass are reported', () => {
    const id = `${ROOM}.send`;
    assertProblem(problemsOf(record([pass(id), pass(id)])), /has two results/);
    assertProblem(problemsOf(record([pass(`${PAGE}.open`)])), /not in scope\.ids/);
    assertProblem(problemsOf(record([{ ...pass(id), expect: [] }])), /pass with 0 of 1/);
    assertProblem(problemsOf(record([{ ...pass(id), expect: fail(id).expect }])), /pass with a failed assertion/);
    assertProblem(
        problemsOf(record([{ ...fail(id), expect: [...fail(id).expect, ...pass(id).expect] }])),
        /fail with 2 of 1/
    );
    assertProblem(problemsOf({ ...record([]), run: '20260102-0304-other' }), /not its folder's name/);
    const gone = record([]);
    gone.scope.ids = [`${ROOM}.gone`];
    assertProblem(problemsOf(gone), /not in the book/);
});

test('evidence is kept for a fail and for a step that blocked, and for nothing else', () => {
    const id = `${ROOM}.send`;
    const blocked = note => ({ ...fail(id), verdict: 'blocked', blocked_by: 'tool', note, expect: [] });
    assertProblem(problemsOf(record([fail(id)])), /fail without <actor>-screen\.png/);
    assertProblem(
        problemsOf(record([blocked('book: step 2: a native picker opens')])),
        /blocked without <actor>-query/
    );
    assert.deepEqual(problemsOf(record([blocked('the net area is off')])), []);
    evidence(id);
    assert.deepEqual(problemsOf(record([fail(id)])), []);
    assertProblem(problemsOf(record([pass(id)])), /pass keeps no evidence/);
});

test('a state the element does not have is recorded as null', () => {
    const id = `${ROOM}.send`;
    evidence(id);
    assert.deepEqual(problemsOf(record([{ ...fail(id), expect: [{ ok: false, actual: { selected: null } }] }])), []);
    assertProblem(problemsOf(record([{ ...fail(id), expect: [{ ok: false, actual: {} }] }])), /actual/);
});

test('the command fails on a record with a problem', () => {
    const run = spawnSync(process.execPath, [path.join(__dirname, 'runs.js'), 'check', save({ format: 1 })]);
    assert.equal(run.status, 1);
    assert.match(String(run.stderr), /schema: /);
});

test('what was not judged is counted apart', () => {
    const skipped = { ...pass(`${ROOM}.empty`), verdict: 'skipped', note: 'needs a person', expect: [] };
    const counts = countRun(record([pass(`${ROOM}.send`), skipped]));
    assert.deepEqual(counts.total, {
        scope: 3,
        judged: 1,
        pass: 1,
        fail: 0,
        blocked: 0,
        undefined: 0,
        skipped: 1,
        none: 1,
    });
    assert.match(formatCounts(counts), /^channels +3 +1 +1 +0/m);
});

test('arguments', () => {
    const options = parseArgs(['list', 'channels', '--priority', 'P0,P1', 'help', '--left-by', 'a', 'b', '--ids']);
    assert.deepEqual(options.names, ['channels', 'help']);
    assert.deepEqual(options.priorities, ['P0', 'P1']);
    assert.deepEqual(options.leftBy, ['a', 'b']);
    assert.equal(options.ids, true);
    assert.deepEqual(parseArgs(['list', '--changed', 'x.tsx']).changed, ['x.tsx']);
    for (const argv of [
        [],
        ['list'],
        ['check'],
        ['check', 'a', 'b'],
        ['list', 'all', '--nope'],
        ['list', 'all', '--priority'],
        ['list', 'all', '--left-by'],
    ]) {
        assert.throws(() => parseArgs(argv), /usage:/);
    }
    assert.throws(() => parseArgs(['list', 'all', '--priority', 'P9']), /not a priority/);
});
