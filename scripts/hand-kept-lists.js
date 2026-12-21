'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { nxGraph } = require('./mobile-release/io');
const { isInBinaryFile } = require('./mobile-release/paths');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const IMPORT =
    /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bjest\.(?:mock|requireActual)\s*\(\s*|^\s*import\s+)['"](@chatic\/[^'"]+)['"]/gm;

const nxEnv = () => ({ ...process.env, NX_DAEMON: 'false', NX_NO_CLOUD: 'true', NX_TUI: 'false' });

const trackedFiles = (root = ROOT) =>
    execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
        .split('\0')
        .filter(file => file && fs.existsSync(path.join(root, file)));

const projectGraph = () => {
    const { nodes, dependencies } = nxGraph();
    const projects = Object.fromEntries(Object.entries(nodes).map(([name, node]) => [name, node.data.root]));
    const edges = Object.fromEntries(
        Object.entries(dependencies).map(([name, list]) => [
            name,
            [...new Set(list.map(edge => edge.target).filter(target => target in projects))],
        ])
    );
    return { projects, edges };
};

const closure = (graph, roots) => {
    const seen = new Set();
    const queue = [...roots];
    while (queue.length) {
        const name = queue.shift();
        if (seen.has(name)) continue;
        seen.add(name);
        queue.push(...(graph.edges[name] ?? []));
    }
    return [...seen].sort();
};

const ownerOf = (graph, file) =>
    Object.entries(graph.projects)
        .filter(([, root]) => root !== '.' && (file === root || file.startsWith(`${root}/`)))
        .sort((a, b) => b[1].length - a[1].length)[0]?.[0];

const owners = new WeakMap();

const filesOf = (graph, files, name) => {
    if (!owners.has(files)) owners.set(files, new Map());
    const byFile = owners.get(files);
    const root = graph.projects[name];
    return files.filter(file => {
        if (!file.startsWith(`${root}/`)) return false;
        if (!byFile.has(file)) byFile.set(file, ownerOf(graph, file));
        return byFile.get(file) === name;
    });
};

const syncCheckGaps = (root = ROOT) => {
    const result = spawnSync('npx', ['nx', 'sync:check'], { cwd: root, env: nxEnv(), encoding: 'utf8' });
    if (result.status === 0) return [];
    const gaps = [];
    let file;
    for (const line of `${result.stdout}\n${result.stderr}`.split('\n')) {
        const header = line.match(/^(\S+\.json):\s*$/);
        if (header) {
            file = header[1];
            continue;
        }
        const entry = line.match(/^\s+-\s+(Missing|Stale|Duplicate) references:\s*(.+)$/);
        if (entry && file) {
            for (const reference of entry[2].split(',').map(item => item.trim())) {
                gaps.push(`${file}: ${entry[1].toLowerCase()} ${reference}`);
            }
        }
    }
    if (!gaps.length) {
        throw new Error(`nx sync:check failed without a reference report:\n${result.stdout}${result.stderr}`);
    }
    return gaps.sort();
};

const readJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const packageNameOf = root => {
    const file = path.join(ROOT, root, 'package.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).name : undefined;
};

const tsconfigPaths = () => readJson('tsconfig.base.json').compilerOptions.paths ?? {};

const tsconfigPathGaps = graph => {
    const paths = tsconfigPaths();
    const gaps = [];
    for (const [key, targets] of Object.entries(paths)) {
        const base = key.match(/^(@[^/]+\/[^/]+|[^@/][^/]*)/)[1];
        for (const target of targets) {
            const concrete = target.replace(/\*.*$/, '');
            if (!fs.existsSync(path.join(ROOT, concrete))) gaps.push(`${key}: ${target} does not exist`);
            const owner = ownerOf(graph, concrete.replace(/\/$/, ''));
            if (!owner) {
                gaps.push(`${key}: ${target} is in no project`);
                continue;
            }
            const name = packageNameOf(graph.projects[owner]) ?? owner;
            if (name !== base) gaps.push(`${key}: ${target} is in ${name}`);
        }
    }
    for (const root of Object.values(graph.projects)) {
        const packageName = packageNameOf(root);
        if (!packageName?.startsWith('@chatic/') || !root.startsWith('libs/')) continue;
        if (!['index.ts', 'index.tsx'].some(entry => fs.existsSync(path.join(ROOT, root, 'src', entry)))) continue;
        if (!(packageName in paths)) gaps.push(`${packageName}: ${root} has no path`);
    }
    return gaps.sort();
};

const RESOLVE = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js'];

const resolveFile = absolute => {
    for (const suffix of RESOLVE) {
        const candidate = `${absolute}${suffix}`;
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return undefined;
};

const tsconfigTarget = (paths, specifier) => {
    if (paths[specifier]) return resolveFile(path.join(ROOT, paths[specifier][0]));
    for (const [key, targets] of Object.entries(paths)) {
        if (!key.endsWith('/*') || !specifier.startsWith(key.slice(0, -1))) continue;
        const rest = specifier.slice(key.length - 1);
        const found = resolveFile(path.join(ROOT, targets[0].replace('*', rest)));
        if (found) return found;
    }
    return undefined;
};

const jestTarget = (config, configDir, specifier) => {
    const rootDir = config.rootDir ? path.resolve(configDir, config.rootDir) : configDir;
    for (const [pattern, targets] of Object.entries(config.moduleNameMapper ?? {})) {
        const match = specifier.match(new RegExp(pattern));
        if (!match) continue;
        for (const target of [].concat(targets)) {
            const mapped = target
                .replace(/\$(\d+)/g, (_, index) => match[Number(index)] ?? '')
                .replace('<rootDir>', rootDir);
            const found = resolveFile(path.resolve(configDir, mapped));
            if (found) return found;
        }
        return null;
    }
    return undefined;
};

const STORAGE_MAPPER = /@chatic\\?\/(?:storage|db)-/;

const importsOf = (graph, files, owner) => {
    const specifiers = new Set();
    for (const name of closure(graph, [owner])) {
        for (const file of filesOf(graph, files, name)) {
            if (!SOURCE.test(file) || file.includes('node_modules/')) continue;
            if (name !== owner && !isInBinaryFile(file)) continue;
            for (const match of fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(IMPORT)) {
                specifiers.add(match[1]);
            }
        }
    }
    return specifiers;
};

const jestMapperGaps = (graph, files) => {
    const paths = tsconfigPaths();
    const gaps = [];
    for (const file of files.filter(file => /(?:^|\/)jest\.config\.js$/.test(file))) {
        const configDir = path.join(ROOT, path.dirname(file));
        const config = require(path.join(ROOT, file));
        const patterns = Object.keys(config.moduleNameMapper ?? {});
        if (!patterns.some(pattern => STORAGE_MAPPER.test(pattern))) continue;
        const owner = ownerOf(graph, path.dirname(file));
        for (const specifier of [...importsOf(graph, files, owner)].sort()) {
            if (!/^@chatic\/(?:storage|db)-/.test(specifier)) continue;
            const expected = tsconfigTarget(paths, specifier);
            const actual = jestTarget(config, configDir, specifier);
            if (actual === undefined) gaps.push(`${file}: ${specifier} is not mapped`);
            else if (actual === null) gaps.push(`${file}: ${specifier} maps to no file`);
            else if (actual !== expected) gaps.push(`${file}: ${specifier} maps to ${path.relative(ROOT, actual)}`);
        }
    }
    return gaps.sort();
};

const workspaceGaps = graph => {
    const workspaces = readJson('package.json').workspaces ?? [];
    const list = Array.isArray(workspaces) ? workspaces : workspaces.packages;
    const gaps = [];
    for (const glob of list) {
        const matches = fs
            .globSync(glob, { cwd: ROOT })
            .filter(dir => fs.existsSync(path.join(ROOT, dir, 'package.json')));
        if (!matches.length) gaps.push(`${glob}: matches no package`);
        const roots = new Set(Object.values(graph.projects));
        for (const dir of matches) {
            if (!roots.has(dir)) gaps.push(`${dir}: workspace ${glob} matches a package that is no project`);
        }
    }
    for (const root of Object.values(graph.projects).sort()) {
        if (root === '.' || !fs.existsSync(path.join(ROOT, root, 'package.json'))) continue;
        if (!list.some(glob => path.matchesGlob(root, glob))) gaps.push(`${root}: in no workspace`);
    }
    return gaps;
};

const workflowFilters = file => {
    const yaml = require('js-yaml');
    const on = yaml.load(fs.readFileSync(path.join(ROOT, file), 'utf8')).on ?? {};
    return Object.entries(typeof on === 'object' ? on : {})
        .filter(([, trigger]) => trigger && (Array.isArray(trigger.paths) || Array.isArray(trigger['paths-ignore'])))
        .map(([event, trigger]) => ({ event, paths: trigger.paths ?? [], ignore: trigger['paths-ignore'] ?? [] }))
        .reduce((merged, filter) => {
            const same = merged.find(
                other => JSON.stringify([other.paths, other.ignore]) === JSON.stringify([filter.paths, filter.ignore])
            );
            if (same) same.event = `${same.event}+${filter.event}`;
            else merged.push(filter);
            return merged;
        }, []);
};

const UNSUPPORTED_GLOB = /[{}]|[@!+]\(/;

const undot = value => value.replace(/(^|\/)\./g, '$1__dot__');

const filterGlobMatches = (file, pattern) => path.matchesGlob(undot(file), undot(pattern));

const filterMatches = (patterns, file, ignore = []) => {
    if (!patterns.length) return !ignore.some(pattern => filterGlobMatches(file, pattern));
    let included = false;
    for (const pattern of patterns) {
        if (pattern.startsWith('!')) {
            if (filterGlobMatches(file, pattern.slice(1))) included = false;
        } else if (filterGlobMatches(file, pattern)) included = true;
    }
    return included;
};

const deadFilterGaps = (files, workflow) =>
    workflowFilters(workflow).flatMap(({ event, paths, ignore }) =>
        [...paths, ...ignore].flatMap(entry => {
            const pattern = entry.replace(/^!/, '');
            if (UNSUPPORTED_GLOB.test(pattern)) return [`${workflow} ${event}: ${entry} uses brace or extglob syntax`];
            if (files.some(file => filterGlobMatches(file, pattern))) return [];
            return [`${workflow} ${event}: ${entry} matches no file`];
        })
    );

const workflowCoverageGaps = (graph, files, workflow, roots) => {
    const gaps = [];
    for (const { event, paths, ignore } of workflowFilters(workflow)) {
        for (const name of closure(graph, roots)) {
            const shipped = filesOf(graph, files, name).filter(isInBinaryFile);
            const missed = shipped.filter(file => !filterMatches(paths, file, ignore));
            if (missed.length && missed.length === shipped.length) {
                gaps.push(`${workflow} ${event}: ${graph.projects[name]}/** (${name})`);
            } else {
                gaps.push(...missed.map(file => `${workflow} ${event}: ${file} (${name})`));
            }
        }
    }
    return gaps.sort();
};

const reviewGlobGaps = files => {
    const script = `
        import * as items from ${JSON.stringify(path.join(ROOT, 'docs/config/skills/dou-ship/references/review-items.mjs'))};
        import fs from 'node:fs';
        const parsed = items.parseItems(fs.readFileSync(${JSON.stringify(path.join(ROOT, 'REVIEW.md'))}, 'utf8'));
        const files = JSON.parse(fs.readFileSync(0, 'utf8'));
        console.log(JSON.stringify(parsed.map(item => ({
            title: item.title,
            paths: item.paths,
            dead: item.paths.filter(glob => !files.some(file => items.globToRegExp(glob).test(file))),
        }))));
    `;
    const parsed = JSON.parse(
        execFileSync('node', ['--input-type=module', '-e', script], {
            encoding: 'utf8',
            input: JSON.stringify(files),
            maxBuffer: 64 * 1024 * 1024,
        })
    );
    return { items: parsed, gaps: parsed.flatMap(item => item.dead.map(glob => `${item.title}: ${glob}`)) };
};

module.exports = {
    closure,
    deadFilterGaps,
    filterMatches,
    jestMapperGaps,
    projectGraph,
    reviewGlobGaps,
    syncCheckGaps,
    trackedFiles,
    tsconfigPathGaps,
    workflowCoverageGaps,
    workflowFilters,
    workspaceGaps,
};
