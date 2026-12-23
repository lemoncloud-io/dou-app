#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MARKER = '<!-- web-e2e-verification -->';
export const MAX_IMAGES = 24;
export const FILE_PREFIX = 'web-e2e-';
export const BRANCH = 'pr-evidence';
export const MAX_ATTEMPTS = 12;
export const MAX_BYTES = 3 * 1024 * 1024;

const usage = `usage:
  pr-verification.mjs publish --pr <n> --evidence <dir> [--evidence <dir>...] [--run <id>] [--repo owner/name]
                              [--remote-url <git url>] [--dry-run]
  pr-verification.mjs cleanup [--repo owner/name] [--remote-url <git url>] [--dry-run]
publish pushes the run's key screenshots to the folder pr-<n>/ of the orphan branch ${BRANCH}, replacing
its own web-e2e-* files and keeping every other file, and creates or updates one "Verification results"
comment on the pull request. cleanup removes the folders of pull requests closed without merging.
Screenshots must come from fake-data runs: the repository is public and git keeps them.`;

export const parseArgs = argv => {
    const options = { command: argv[0], evidence: [], dryRun: false };
    for (let i = 1; i < argv.length; i += 1) {
        const arg = argv[i];
        const next = () => argv[(i += 1)];
        if (arg === '--pr') options.pr = next();
        else if (arg === '--evidence') options.evidence.push(next());
        else if (arg === '--run') options.run = next();
        else if (arg === '--repo') options.repo = next();
        else if (arg === '--remote-url') options.remoteUrl = next();
        else if (arg === '--dry-run') options.dryRun = true;
        else throw new Error(`unknown argument ${arg}\n${usage}`);
    }
    if (!['publish', 'cleanup'].includes(options.command)) throw new Error(usage);
    if (options.command === 'publish' && !/^\d+$/.test(String(options.pr ?? ''))) {
        throw new Error(`--pr <number> is required\n${usage}`);
    }
    if (options.command === 'publish' && options.evidence.length === 0) {
        throw new Error(`--evidence is required\n${usage}`);
    }
    return options;
};

export const folderFor = pr => `pr-${pr}`;

export const readEvidence = dirs =>
    dirs
        .filter(dir => existsSync(join(dir, 'summary.json')))
        .map(dir => ({ dir, summary: JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')) }));

const failed = scenario => !scenario.expected && scenario.status !== 'skipped';
const isTagged = (scenario, tag) => (scenario.tags ?? []).includes(tag);

export const selectImages = runs => {
    const picked = [];
    const add = (dir, scenario, image, role) => {
        if (picked.some(entry => entry.source === join(dir, image.file))) return;
        picked.push({
            source: join(dir, image.file),
            name: `${FILE_PREFIX}${basename(image.file)}`,
            caption: image.caption,
            role,
            scenario,
        });
    };
    for (const { dir, summary } of runs) {
        for (const scenario of summary.scenarios) {
            if (isTagged(scenario, '@visual') && failed(scenario)) {
                for (const image of scenario.visualImages ?? []) add(dir, scenario, image, 'visual');
            }
        }
    }
    for (const { dir, summary } of runs) {
        for (const scenario of summary.scenarios) {
            const last = (scenario.screenshots ?? []).at(-1);
            const shown = picked.some(entry => entry.role === 'chaos' && entry.scenario.title === scenario.title);
            if (last && isTagged(scenario, '@chaos') && !scenario.repeat && !shown) add(dir, scenario, last, 'chaos');
        }
    }
    for (const { dir, summary } of runs) {
        for (const scenario of summary.scenarios) {
            const last = (scenario.screenshots ?? []).at(-1);
            if (last && failed(scenario) && !isTagged(scenario, '@visual')) add(dir, scenario, last, 'failure');
        }
    }
    return picked.slice(0, MAX_IMAGES);
};

const icon = scenario =>
    !scenario
        ? '—'
        : scenario.status === 'flaky'
          ? '⚠️ flaky'
          : failed(scenario)
            ? '❌'
            : scenario.status === 'skipped'
              ? '⏭️'
              : '✅';

const cell = text => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');

const median = values => {
    const numbers = values.filter(value => value !== null && value !== undefined).sort((a, b) => a - b);
    return numbers.length ? numbers[Math.floor((numbers.length - 1) / 2)] : null;
};

export const buildBody = ({ runs, images, imageUrl, runUrl }) => {
    const scenarios = runs.flatMap(({ summary }) => summary.scenarios);
    const projects = [...new Set(scenarios.map(scenario => scenario.project))].sort();
    const commits = [...new Set(runs.map(({ summary }) => summary.commit).filter(Boolean))];
    const anyFailed = scenarios.some(failed);
    const lines = [MARKER, '## Verification results', ''];
    lines.push(
        `${anyFailed ? '❌ Failed' : '✅ Passed'} · web-e2e${commits.length ? ` · ${commits.map(c => `\`${c}\``).join(', ')}` : ''}${runUrl ? ` · [run](${runUrl})` : ''}`,
        ''
    );
    lines.push('| Platform | Passed | Failed | Flaky | Skipped |', '| --- | --- | --- | --- | --- |');
    for (const project of projects) {
        const own = scenarios.filter(scenario => scenario.project === project);
        const count = test => own.filter(test).length;
        lines.push(
            `| ${project} | ${count(s => s.status === 'passed' && s.expected)} | ${count(s => failed(s) && s.status !== 'flaky')} | ${count(s => s.status === 'flaky')} | ${count(s => s.status === 'skipped')} |`
        );
    }
    lines.push('');

    const failures = scenarios.filter(scenario => failed(scenario) && scenario.status !== 'flaky');
    if (failures.length) {
        lines.push('### Failed', '');
        for (const scenario of failures) {
            const reason = (scenario.error ?? '').split('\n').find(line => line.trim()) ?? scenario.status;
            lines.push(
                `- **${cell(scenario.title)}** (${scenario.project}, \`${scenario.spec}\`): ${cell(reason).slice(0, 200)}`
            );
        }
        lines.push('');
    }

    const visual = scenarios.filter(scenario => isTagged(scenario, '@visual'));
    if (visual.length) {
        const differ = visual.filter(failed);
        lines.push(`### Visual regression ${differ.length ? '❌' : '✅'}`, '');
        lines.push(`${visual.length} scenarios compared with the baselines; ${differ.length} failed.`, '');
        const shots = images.filter(image => image.role === 'visual');
        if (shots.length) {
            const rows = new Map();
            for (const image of shots) {
                const [, base = image.caption, kind = 'actual'] =
                    /^(.*)-(expected|actual|diff)\.png$/.exec(image.caption) ?? [];
                const key = `${image.scenario.title}\u0000${image.scenario.project}\u0000${base}`;
                const row = rows.get(key) ?? { image, base, cells: {} };
                row.cells[kind] = `<img src="${imageUrl(image.name)}" width="160">`;
                rows.set(key, row);
            }
            lines.push('| Screen | Baseline | Actual | Diff |', '| --- | --- | --- | --- |');
            for (const { image, base, cells } of rows.values()) {
                lines.push(
                    `| ${cell(base)} · ${image.scenario.project} | ${cells.expected ?? ''} | ${cells.actual ?? ''} | ${cells.diff ?? ''} |`
                );
            }
            lines.push('');
        }
    }

    const titles = (filter, by = scenario => scenario.title) => [...new Set(scenarios.filter(filter).map(by))];
    const byTitle = (title, project) =>
        scenarios.find(scenario => scenario.title === title && scenario.project === project && !scenario.repeat);
    const chaos = titles(scenario => isTagged(scenario, '@chaos'));
    if (chaos.length) {
        lines.push('### Chaos', '');
        lines.push(
            `| Scenario | ${projects.join(' | ')} | End state |`,
            `| --- | ${projects.map(() => '---').join(' | ')} | --- |`
        );
        for (const title of chaos) {
            const shot = images.find(image => image.role === 'chaos' && image.scenario.title === title);
            const end = shot ? `<img src="${imageUrl(shot.name)}" width="140">` : '';
            lines.push(
                `| ${cell(title)} | ${projects.map(project => icon(byTitle(title, project))).join(' | ')} | ${end} |`
            );
        }
        lines.push('');
    }

    const measured = scenarios.filter(scenario => (scenario.metrics ?? []).length);
    if (measured.length) {
        lines.push(
            '### Load',
            '',
            `| Scenario | Measure | ${projects.join(' | ')} |`,
            `| --- | --- | ${projects.map(() => '---:').join(' | ')} |`
        );
        const rows = new Map();
        for (const scenario of measured) {
            for (const metric of scenario.metrics) {
                const key = `${scenario.title}\u0000${metric.name}`;
                const row = rows.get(key) ?? { scenario: scenario.title, metric, values: {} };
                (row.values[scenario.project] ??= []).push(metric.value);
                rows.set(key, row);
            }
        }
        for (const row of rows.values()) {
            const unit = row.metric.unit === 'count' ? '' : ` ${row.metric.unit}`;
            const values = projects.map(project => {
                const value = median(row.values[project] ?? []);
                return value === null ? 'n/a' : `${value}${unit}`;
            });
            lines.push(`| ${cell(row.scenario)} | ${cell(row.metric.name)} | ${values.join(' | ')} |`);
        }
        lines.push('', 'Medians over the repeats in this run; times are not budgets.', '');
    }

    const failureShots = images.filter(image => image.role === 'failure');
    if (failureShots.length) {
        lines.push('### Last screen of each failure', '', '| Scenario | Image |', '| --- | --- |');
        for (const image of failureShots) {
            lines.push(
                `| ${cell(image.scenario.title)} (${image.scenario.project}) | <img src="${imageUrl(image.name)}" width="180"> |`
            );
        }
        lines.push('');
    }

    const all = titles(
        () => true,
        scenario => `${scenario.spec}\u0000${scenario.title}`
    );
    lines.push(`<details><summary>All scenarios (${all.length})</summary>`, '');
    lines.push(
        `| Spec | Scenario | ${projects.join(' | ')} |`,
        `| --- | --- | ${projects.map(() => '---').join(' | ')} |`
    );
    for (const key of all) {
        const [spec, title] = key.split('\u0000');
        lines.push(
            `| \`${spec}\` | ${cell(title)} | ${projects.map(project => icon(byTitle(title, project))).join(' | ')} |`
        );
    }
    lines.push('', '</details>', '');
    return lines.join('\n');
};

const git = (args, cwd) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const remoteUrlOf = options => options.remoteUrl ?? git(['remote', 'get-url', 'origin']);

const LOST_RACE = /\[rejected\]|cannot lock ref|reference already exists|failed to update ref|incorrect old value/i;

const pause = attempt => new Promise(done => setTimeout(done, Math.random() * Math.min(5000, 500 * attempt)));

const scratchGit = cwd => {
    const outer = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'];
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !outer.includes(name)));
    return (args, input = '') =>
        execFileSync('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...args], {
            cwd,
            input,
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
            stdio: ['pipe', 'pipe', 'pipe'],
            env: { ...env, LC_ALL: 'C' },
        }).trim();
};

export const updateEvidence = async ({ remoteUrl, message, plan, attempts = MAX_ATTEMPTS, wait = pause }) => {
    const work = mkdtempSync(join(tmpdir(), 'pr-evidence-'));
    const run = scratchGit(work);
    const ref = `refs/heads/${BRANCH}`;
    try {
        run(['init', '-q']);
        run(['remote', 'add', 'origin', remoteUrl]);
        for (let attempt = 1; attempt <= attempts; attempt += 1) {
            const exists = run(['ls-remote', 'origin', ref]) !== '';
            if (exists) run(['fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', ref]);
            const parent = exists ? run(['rev-parse', 'FETCH_HEAD']) : null;
            run(['read-tree', ...(parent ? [parent] : ['--empty'])]);
            const paths = parent ? run(['ls-tree', '-r', '-z', '--name-only', parent]).split('\0').filter(Boolean) : [];

            const { remove = [], add = [] } = await plan(paths);
            run(['update-index', '-z', '--force-remove', '--stdin'], remove.map(path => `${path}\0`).join(''));
            for (const { path, source } of add) {
                const blob = run(['hash-object', '-w', '--no-filters', resolve(source)]);
                run(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`]);
            }
            const tree = run(['write-tree', '--missing-ok']);
            if (parent ? tree === run(['rev-parse', `${parent}^{tree}`]) : add.length === 0) return parent;

            const identity = ['-c', 'user.name=web-e2e', '-c', 'user.email=web-e2e@users.noreply.github.com'];
            const commit = run([...identity, 'commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message]);
            try {
                run(['push', '-q', 'origin', `${commit}:${ref}`]);
                return commit;
            } catch (error) {
                if (!LOST_RACE.test(String(error.stderr))) throw error;
            }
            if (attempt < attempts) await wait(attempt);
        }
        throw new Error(`${BRANCH}: other pushes won ${attempts} times in a row; nothing was published`);
    } finally {
        rmSync(work, { recursive: true, force: true });
    }
};

export const pushImages = ({ pr, images, remoteUrl, runId, ...rest }) => {
    const own = `${folderFor(pr)}/${FILE_PREFIX}`;
    return updateEvidence({
        remoteUrl,
        message: `web-e2e screenshots for #${pr}${runId ? ` (run ${runId})` : ''}`,
        plan: paths => ({
            remove: paths.filter(path => path.startsWith(own)),
            add: images
                .filter(image => statSync(image.source).size <= MAX_BYTES)
                .map(image => ({ path: `${folderFor(pr)}/${image.name}`, source: image.source })),
        }),
        ...rest,
    });
};

const github = async (path, { method = 'GET', body } = {}) => {
    const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
    if (!token) throw new Error('GITHUB_TOKEN (or GH_TOKEN) is required to write the comment');
    const response = await fetch(`https://api.github.com/${path}`, {
        method,
        headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/vnd.github+json',
            'content-type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.json();
};

export const upsertComment = async ({ repo, pr, body, api = github }) => {
    for (let page = 1; page < 50; page += 1) {
        const comments = await api(`repos/${repo}/issues/${pr}/comments?per_page=100&page=${page}`);
        const mine = comments.find(comment => String(comment.body ?? '').startsWith(MARKER));
        if (mine) return api(`repos/${repo}/issues/comments/${mine.id}`, { method: 'PATCH', body: { body } });
        if (comments.length < 100) break;
    }
    return api(`repos/${repo}/issues/${pr}/comments`, { method: 'POST', body: { body } });
};

const STATES_PER_QUERY = 100;

export const readPullStates = async ({ repo, numbers, api = github }) => {
    const [owner, name] = repo.split('/');
    const states = new Map();
    for (let i = 0; i < numbers.length; i += STATES_PER_QUERY) {
        const fields = numbers
            .slice(i, i + STATES_PER_QUERY)
            .map(number => `p${number}: pullRequest(number: ${number}) { number state }`);
        const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join(' ')} } }`;
        try {
            const { data, errors = [] } = await api('graphql', {
                method: 'POST',
                body: { query, variables: { owner, name } },
            });
            if (errors.length) console.warn([...new Set(errors.map(error => error.message))].join('\n'));
            for (const pull of Object.values(data?.repository ?? {})) if (pull) states.set(pull.number, pull.state);
        } catch (error) {
            console.warn(`could not read ${fields.length} pull request states: ${error.message}`);
        }
    }
    return states;
};

export const cleanupEvidence = async ({ repo, remoteUrl, api = github, dryRun = false, ...rest }) => {
    let report;
    const plan = async paths => {
        const numbers = [...new Set(paths.map(path => /^pr-(\d+)\//.exec(path)?.[1]).filter(Boolean))].map(Number);
        const states = await readPullStates({ repo, numbers, api });
        if (numbers.length && states.size === 0) {
            throw new Error('no pull request state could be read; nothing removed');
        }
        const removed = numbers.filter(number => states.get(number) === 'CLOSED');
        report = { removed, unread: numbers.filter(number => !states.has(number)) };
        const folders = removed.map(number => `${folderFor(number)}/`);
        return { remove: dryRun ? [] : paths.filter(path => folders.some(folder => path.startsWith(folder))) };
    };
    await updateEvidence({
        remoteUrl,
        message: 'remove the screenshots of pull requests closed without merging',
        plan,
        ...rest,
    });
    return report;
};

const repoOf = options => {
    if (options.repo) return options.repo;
    if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
    const match = remoteUrlOf(options).match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/);
    if (!match) throw new Error('--repo owner/name is required');
    return match[1];
};

export const main = async argv => {
    const options = parseArgs(argv);
    if (options.command === 'cleanup') {
        const { removed, unread } = await cleanupEvidence({
            repo: repoOf(options),
            remoteUrl: remoteUrlOf(options),
            dryRun: options.dryRun,
        });
        const list = numbers => numbers.map(folderFor).join(', ') || 'none';
        console.log(`${options.dryRun ? 'would remove' : 'removed'}: ${list(removed)}`);
        console.log(`kept, state not read: ${list(unread)}`);
        return;
    }
    const runs = readEvidence(options.evidence);
    if (runs.length === 0) throw new Error(`no summary.json under ${options.evidence.join(', ')}`);
    const images = selectImages(runs);
    const repo = repoOf(options);
    const imageUrl = name =>
        `https://raw.githubusercontent.com/${repo}/${BRANCH}/${folderFor(options.pr)}/${name}${options.run ? `?run=${options.run}` : ''}`;
    const runUrl = options.run ? `https://github.com/${repo}/actions/runs/${options.run}` : undefined;
    const body = buildBody({ runs, images, imageUrl, runUrl });
    if (options.dryRun) {
        console.log(images.map(image => `${image.role}\t${image.source}`).join('\n'));
        console.log(body);
        return;
    }
    if (images.length) {
        await pushImages({ pr: options.pr, images, remoteUrl: remoteUrlOf(options), runId: options.run });
    }
    const comment = await upsertComment({ repo, pr: options.pr, body });
    console.log(
        `comment ${comment.html_url ?? comment.id}; ${images.length} images in ${BRANCH}/${folderFor(options.pr)}`
    );
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    main(process.argv.slice(2)).catch(error => {
        console.error(error.message ?? error);
        process.exit(1);
    });
}
