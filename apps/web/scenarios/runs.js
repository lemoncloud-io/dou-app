const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Ajv = require('ajv');

const { DEFAULT_REPO_ROOT, checkBook } = require('./check');
const { screensOf } = require('./coverage');

const RUN_SCHEMA = JSON.parse(fs.readFileSync(path.join(__dirname, 'schema/run.schema.json'), 'utf8'));
const RUNS_DIR = path.join(os.homedir(), '.dou/scenario-runs');
const PRIORITIES = ['P0', 'P1', 'P2'];
const EVIDENCE = ['query.json', 'expect.json', 'screen.png'];
const STOPPED_AT_STEP = /\bstep \d+:/;
const SKIPPED = 'skipped';
const USAGE = [
    'usage: runs.js list <all|feature|screen id|scenario id>... [--priority P0,P1] [--changed <file>...]',
    '                    [--left-by <run>...] [--ids]',
    '       runs.js check <run>',
    '<run> is a run id under ~/.dou/scenario-runs, or the path of a run folder',
].join('\n');

const validateRun = new Ajv({ allErrors: true, strict: false }).compile(RUN_SCHEMA);

function loadBook(repoRoot) {
    const { screens, unreadable } = checkBook({ repoRoot });
    if (unreadable.length > 0) throw new Error(`cannot read ${unreadable.join(', ')}; run web:scenario-check`);
    return screens.flatMap(({ file, doc }) =>
        doc.scenarios.map(scenario => ({ ...scenario, screen: doc.screen.id, file }))
    );
}

const featureOf = id => id.split('.')[1];

function selectScope(
    { names = [], priorities = [], changed = null, leftBy = [] },
    { repoRoot = DEFAULT_REPO_ROOT } = {}
) {
    const book = loadBook(repoRoot);
    const labelsOf = scenario => ['all', featureOf(scenario.id), scenario.screen, scenario.id];
    for (const name of names) {
        if (!book.some(scenario => labelsOf(scenario).includes(name))) {
            throw new Error(`nothing in the book is "${name}"`);
        }
    }
    const reached = changed && new Set(screensOf(changed, { repoRoot }).map(({ id }) => id));
    const isEdited = ({ file }) =>
        changed.some(name => path.resolve(repoRoot, name) === path.resolve(repoRoot, 'apps/web/scenarios', file));
    const inScope = book.filter(
        scenario =>
            (names.length === 0 || labelsOf(scenario).some(name => names.includes(name))) &&
            (priorities.length === 0 || priorities.includes(scenario.priority)) &&
            (!reached || reached.has(scenario.screen) || isEdited(scenario))
    );
    const order = ({ actors, seed, id }) => `${actors.length > 1 ? 1 : 0} ${seed} ${id}`;
    const ready = inScope
        .filter(scenario => scenario.status === 'ready')
        .sort((a, b) => (order(a) < order(b) ? -1 : 1));
    const judged = judgedIds(leftBy, book);
    const left = ready.filter(({ id }) => !judged.has(id));
    return { left, judged: ready.length - left.length, notReady: inScope.length - ready.length };
}

function readRun(run) {
    const dir = /[/\\]/.test(run) ? path.resolve(run) : path.join(RUNS_DIR, run);
    const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'));
    const problems = validateRun(summary)
        ? []
        : [
              ...new Set(
                  validateRun.errors
                      .filter(error => error.keyword !== 'if')
                      .map(error => `schema: ${error.instancePath || '/'} ${error.message}`)
              ),
          ];
    return { dir, summary, problems };
}

function resultProblems(results, book) {
    const wanted = new Map(book.map(scenario => [scenario.id, scenario.expect?.length]));
    const seen = new Set();
    return results.flatMap(({ id, verdict, expect }) => {
        const messages = [];
        if (seen.has(id)) messages.push('has two results');
        seen.add(id);
        if (verdict === 'pass' && expect.some(({ ok }) => !ok)) messages.push('pass with a failed assertion');
        const count = wanted.get(id) ?? expect.length;
        if (expect.length !== count && (verdict === 'pass' || expect.length > 0)) {
            messages.push(`${verdict} with ${expect.length} of ${count} assertion(s)`);
        }
        return messages.map(message => ({ id, message }));
    });
}

function judgedIds(runs, book) {
    return new Set(
        runs.flatMap(run => {
            const { summary, problems } = readRun(run);
            if (problems.length > 0) throw new Error(`${run} is not a valid record; see runs.js check ${run}`);
            const doubtful = new Set(resultProblems(summary.results, book).map(({ id }) => id));
            return summary.results
                .filter(({ id, verdict }) => verdict !== SKIPPED && !doubtful.has(id))
                .map(({ id }) => id);
        })
    );
}

function evidenceProblems(dir, { id, verdict, note = '' }) {
    const folder = path.join(dir, id);
    const files = fs.existsSync(folder) ? fs.readdirSync(folder) : null;
    if (verdict !== 'fail' && verdict !== 'blocked') return files ? [`${id}: ${verdict} keeps no evidence`] : [];
    if (verdict === 'blocked' && !files && !STOPPED_AT_STEP.test(note)) return [];
    return EVIDENCE.filter(kind => !files?.some(file => file.endsWith(`-${kind}`))).map(
        kind => `${id}: ${verdict} without <actor>-${kind}`
    );
}

function checkRun(run, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
    const { dir, summary, problems } = readRun(run);
    if (problems.length > 0) return { summary: null, problems };
    const book = loadBook(repoRoot);
    const known = new Set(book.map(({ id }) => id));
    const scope = new Set(summary.scope.ids);
    if (summary.run !== path.basename(dir)) problems.push(`run "${summary.run}" is not its folder's name`);
    problems.push(
        ...summary.scope.ids.filter(id => !known.has(id)).map(id => `${id}: in scope but not in the book`),
        ...summary.results
            .filter(({ id }) => !scope.has(id))
            .map(({ id }) => `${id}: has a result but is not in scope.ids`),
        ...resultProblems(summary.results, book).map(({ id, message }) => `${id}: ${message}`),
        ...summary.results.flatMap(result => evidenceProblems(dir, result))
    );
    return { summary, problems };
}

function countRun({ scope, results }) {
    const verdictOf = new Map(results.map(({ id, verdict }) => [id, verdict]));
    const features = {};
    const total = { scope: 0, judged: 0, pass: 0, fail: 0, blocked: 0, undefined: 0, skipped: 0, none: 0 };
    for (const id of scope.ids) {
        const verdict = verdictOf.get(id) ?? 'none';
        const row = (features[featureOf(id)] ??= Object.fromEntries(Object.keys(total).map(key => [key, 0])));
        for (const counts of [total, row]) {
            counts.scope += 1;
            counts[verdict] += 1;
            if (verdict !== SKIPPED && verdict !== 'none') counts.judged += 1;
        }
    }
    return { total, features };
}

function formatCounts({ total, features }) {
    const rows = [...Object.entries(features).sort(([a], [b]) => a.localeCompare(b)), ['total', total]];
    const width = Math.max(...rows.map(([name]) => name.length), 'feature'.length);
    const keys = Object.keys(total);
    const line = (name, cells) => [name.padEnd(width), ...cells].join('  ');
    return [
        line('feature', keys),
        ...rows.map(([name, counts]) =>
            line(
                name,
                keys.map(key => String(counts[key]).padStart(key.length))
            )
        ),
    ].join('\n');
}

function parseArgs(argv) {
    const [command, ...rest] = argv;
    const options = { command, names: [], priorities: [], changed: null, leftBy: [], ids: false };
    let into = options.names;
    for (const arg of rest) {
        if (arg === '--changed') into = options.changed ??= [];
        else if (arg === '--left-by') into = options.leftBy;
        else if (arg === '--priority') into = options.priorities;
        else if (arg === '--ids') options.ids = true;
        else if (arg.startsWith('--')) throw new Error(`unknown argument "${arg}"\n${USAGE}`);
        else if (into === options.priorities) {
            into.push(...arg.split(','));
            into = options.names;
        } else into.push(arg);
    }
    const unknown = options.priorities.find(priority => !PRIORITIES.includes(priority));
    if (unknown) throw new Error(`"${unknown}" is not a priority (${PRIORITIES.join(', ')})`);
    const isEmptyFlag =
        (rest.includes('--priority') && options.priorities.length === 0) ||
        (rest.includes('--left-by') && options.leftBy.length === 0);
    const isList = command === 'list' && (options.names.length > 0 || options.changed);
    const isCheck = command === 'check' && options.names.length === 1 && rest.length === 1;
    if (isEmptyFlag || (!isList && !isCheck)) throw new Error(USAGE);
    return options;
}

function printList(options) {
    const { left, judged, notReady } = selectScope(options);
    if (options.ids) {
        console.log(JSON.stringify(left.map(({ id }) => id)));
        return;
    }
    for (const { id, priority, seed, actors } of left) console.log([id, priority, seed, actors.join('+')].join('\t'));
    const already = options.leftBy.length > 0 ? `, ${judged} already judged` : '';
    console.log(`scenario runs: ${left.length} to run${already}, ${notReady} in scope but not ready`);
}

function printCheck(run) {
    const { summary, problems } = checkRun(run);
    for (const problem of problems) console.error(problem);
    if (summary) {
        console.log(formatCounts(countRun(summary)));
        const flaky = summary.results.filter(result => result.flaky).length;
        console.log(`flaky ${flaky}; ${summary.ended ? `ended ${summary.ended}` : 'the run has not ended'}`);
    }
    if (problems.length > 0) {
        console.error(`scenario runs: ${problems.length} problem(s)`);
        process.exitCode = 1;
    }
}

function main(argv) {
    const options = parseArgs(argv);
    if (options.command === 'list') printList(options);
    else printCheck(options.names[0]);
}

if (require.main === module) {
    try {
        main(process.argv.slice(2));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { checkRun, countRun, formatCounts, parseArgs, selectScope };
