#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SPECS_DIR = join(HERE, '..', 'src', 'specs');
export const SECONDS_FILE = join(HERE, '..', 'e2e-seconds.json');

const usage = `usage:
  e2e-shards.mjs --project <name> --index <i> --total <n>
    prints one Playwright file filter per line for shard i of n of the project, the longest spec
    files first by e2e-seconds.json
  e2e-shards.mjs --record <evidence dir> [<evidence dir>...]
    rewrites e2e-seconds.json from the scenario times in each dir's summary.json`;

export const parseArgs = argv => {
    if (argv[0] === '--record') {
        if (argv.length < 2) throw new Error(usage);
        return { record: argv.slice(1) };
    }
    const options = { project: null, index: null, total: null };
    for (let i = 0; i < argv.length; i += 1) {
        const value = argv[i + 1];
        if (argv[i] === '--project') options.project = value;
        else if (argv[i] === '--index') options.index = Number(value);
        else if (argv[i] === '--total') options.total = Number(value);
        else throw new Error(`unknown argument ${argv[i]}\n${usage}`);
        i += 1;
    }
    if (
        !options.project ||
        !Number.isInteger(options.total) ||
        options.total < 1 ||
        !Number.isInteger(options.index) ||
        options.index < 1 ||
        options.index > options.total
    ) {
        throw new Error(usage);
    }
    return options;
};

export const listSpecs = (dir = SPECS_DIR) =>
    readdirSync(dir, { recursive: true })
        .map(String)
        .filter(file => file.endsWith('.spec.ts'))
        .map(file => file.split(sep).join('/'))
        .sort();

export const planShards = (files, total, seconds) => {
    const known = files
        .map(file => seconds[file])
        .filter(value => value !== undefined)
        .sort((a, b) => a - b);
    const fallback = known.length ? known[Math.floor(known.length / 2)] : 1;
    const shards = Array.from({ length: total }, () => ({ files: [], seconds: 0 }));
    const weighted = files
        .map(file => ({ file, cost: seconds[file] ?? fallback }))
        .sort((a, b) => b.cost - a.cost || a.file.localeCompare(b.file));
    for (const { file, cost } of weighted) {
        const lightest = shards.reduce((best, shard) => (shard.seconds < best.seconds ? shard : best));
        lightest.files.push(file);
        lightest.seconds += cost;
    }
    const planned = shards.flatMap(shard => shard.files);
    if (planned.length !== files.length || new Set(planned).size !== files.length) {
        throw new Error(`shards hold ${new Set(planned).size} distinct spec files, expected ${files.length}`);
    }
    return shards;
};

export const EXCLUDED_TAGS = ['@visual', '@load'];

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const fileFilter = file => `/src/specs/${escapeRegExp(file)}$`;

export const recordSeconds = (summaries, files) => {
    const totals = {};
    for (const summary of summaries) {
        for (const scenario of summary.scenarios ?? []) {
            if (!scenario.project || !scenario.spec) continue;
            if ((scenario.tags ?? []).some(tag => EXCLUDED_TAGS.includes(tag))) continue;
            const project = (totals[scenario.project] ??= {});
            project[scenario.spec] = (project[scenario.spec] ?? 0) + (scenario.durationMs ?? 0);
        }
    }
    return Object.fromEntries(
        Object.keys(totals)
            .sort()
            .map(project => [
                project,
                Object.fromEntries(files.map(file => [file, Math.round((totals[project][file] ?? 0) / 1000)])),
            ])
    );
};

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

const main = () => {
    const options = parseArgs(process.argv.slice(2));
    const files = listSpecs();
    if (options.record) {
        const summaries = options.record.map(dir => readJson(join(dir, 'summary.json')));
        const recorded = recordSeconds(summaries, files);
        const kept = readJson(SECONDS_FILE);
        const next = Object.fromEntries(
            Object.keys({ ...kept, ...recorded })
                .sort()
                .map(project => [project, recorded[project] ?? kept[project]])
        );
        writeFileSync(SECONDS_FILE, `${JSON.stringify(next, null, 4)}\n`);
        console.log(
            `recorded ${files.length} spec file(s) for ${Object.keys(recorded).join(', ') || 'no project'} in ${relative(process.cwd(), SECONDS_FILE)}`
        );
        return;
    }
    const seconds = readJson(SECONDS_FILE)[options.project] ?? {};
    const plan = planShards(files, options.total, seconds);
    console.log(plan[options.index - 1].files.map(fileFilter).join('\n'));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        main();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
