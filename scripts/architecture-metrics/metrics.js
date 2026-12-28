const path = require('path');

const { findBoundaryDisables } = require('../ratchet/boundary-disable');
const { findPlatformAccess } = require('../ratchet/platform-api');
const { crossPairs } = require('../ratchet/web-desktop-duplication');

const CODE = /\.(?:[cm]?[jt]sx?)$/;
const TEST = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:(?:^|\/)__tests__\/)|(?:(?:^|\/)__mocks__\/)/;
const isCode = file => CODE.test(file) && !file.includes('node_modules/');
const isTest = file => TEST.test(file);
const under = (file, ...prefixes) => prefixes.some(prefix => file.startsWith(prefix));
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const findAll = (repo, files, pattern) => {
    const hits = [];
    for (const file of files) {
        const text = repo.read(file);
        const seen = new Set();
        for (const match of text.matchAll(pattern)) {
            const line = lineOf(text, match.index);
            if (seen.has(line)) continue;
            seen.add(line);
            hits.push({ file, line, text: match[0].trim() });
        }
    }
    return hits;
};

const projectManifests = repo => {
    const projects = new Map();
    for (const file of repo.files) {
        if (!under(file, 'apps/', 'libs/') || file.includes('node_modules/')) continue;
        if (!/(?:^|\/)(?:project|package)\.json$/.test(file)) continue;
        const dir = path.posix.dirname(file);
        let json;
        try {
            json = JSON.parse(repo.read(file));
        } catch {
            continue;
        }
        const entry = projects.get(dir) ?? { dir, names: new Set(), tags: new Set() };
        if (json.name) entry.names.add(json.name);
        for (const tag of json.tags ?? json.nx?.tags ?? []) entry.tags.add(tag);
        projects.set(dir, entry);
    }
    return [...projects.values()];
};

const toolPackageNames = repo =>
    repo.files
        .filter(file => under(file, 'tools/') && !file.includes('node_modules/') && /\/package\.json$/.test(file))
        .map(file => {
            try {
                return JSON.parse(repo.read(file)).name;
            } catch {
                return undefined;
            }
        })
        .filter(Boolean);

const knownPackageNames = repo => {
    const names = new Set(toolPackageNames(repo));
    for (const project of projectManifests(repo)) for (const name of project.names) names.add(name);
    if (repo.files.includes('tsconfig.base.json')) {
        try {
            const base = JSON.parse(repo.read('tsconfig.base.json'));
            for (const key of Object.keys(base.compilerOptions?.paths ?? {})) names.add(key.replace(/\/\*$/, ''));
        } catch {
            return names;
        }
    }
    return names;
};

const directoriesOf = files => {
    const dirs = new Set();
    for (const file of files) {
        let dir = file;
        while (dir.includes('/')) {
            dir = dir.slice(0, dir.lastIndexOf('/'));
            dirs.add(dir);
        }
    }
    return dirs;
};

const guardFiles = (repo, { workflows }) =>
    repo.files.filter(
        file =>
            !file.includes('node_modules/') &&
            !file.includes('architecture-metrics') &&
            (isTest(file) ||
                /^scripts\/(?:check-[^/]+|gate)\.js$/.test(file) ||
                (workflows && /^\.github\/workflows\//.test(file)))
    );

const guarded = (repo, patterns, { workflows = false } = {}) =>
    guardFiles(repo, { workflows }).some(file => {
        const text = repo.read(file);
        return patterns.every(pattern => pattern.test(text));
    });

const RETIRED_MENTION =
    /\b(?:was|were|former|formerly|old|older|until|renamed|retired|gone|removed|no longer|used to|there is no|does not exist)\b/i;

const proseOf = text => text.replace(/`[^`\n]*`/g, ' ');

const PORT_FAMILIES = {
    storage: 'libs/storage/',
    transport: 'libs/core/transport/',
    auth: 'libs/core/auth/',
    db: 'libs/db/',
    foreground: 'libs/runtime/adapters/',
};

const CONTRACT_TEST = /\.contract\.test\.[cm]?[jt]sx?$/;

const IMPLEMENTATION_TAGS = [
    'layer:adapter',
    'layer:bridge',
    'layer:ui',
    'layer:app',
    'layer:feature',
    'layer:runtime',
    'layer:binding',
];

const METRICS = [
    {
        id: 'A1',
        title: 'eslint-disable for @nx/enforce-module-boundaries in apps/ and libs/',
        measure(repo) {
            const hits = findBoundaryDisables(repo.files, file => repo.read(file));
            const withoutTests = hits.filter(hit => !isTest(hit.file));
            return {
                value: withoutTests.length,
                parts: { withTests: hits.length, withoutTests: withoutTests.length },
                findings: hits,
            };
        },
    },
    {
        id: 'A2',
        title: 'layer tags in use with no depConstraint in eslint.config.mjs',
        measure(repo) {
            const config = repo.files.includes('eslint.config.mjs') ? repo.read('eslint.config.mjs') : '';
            const constrained = new Set([...config.matchAll(/sourceTag:\s*['"]([^'"]+)['"]/g)].map(match => match[1]));
            const used = new Set();
            for (const project of projectManifests(repo))
                for (const tag of project.tags) if (tag.startsWith('layer:')) used.add(tag);
            const missing = [...used].filter(tag => !constrained.has(tag)).sort();
            return { value: missing.length, findings: missing.map(tag => ({ text: tag })) };
        },
    },
    {
        id: 'A3',
        title: 'app feature code calling platform APIs or importing @chatic/bridge-client',
        measure(repo) {
            const { platformCalls, bridgeClientImports } = findPlatformAccess(repo.files, file => repo.read(file));
            return {
                value: platformCalls.length + bridgeClientImports.length,
                parts: { platformCalls: platformCalls.length, bridgeClientImports: bridgeClientImports.length },
                findings: [...platformCalls, ...bridgeClientImports],
            };
        },
    },
    {
        id: 'A4',
        title: 'platform or implementation package imports inside libs/contracts/ports',
        measure(repo) {
            const byName = new Map();
            for (const project of projectManifests(repo))
                for (const name of project.names) byName.set(name, project.tags);
            const files = repo.files.filter(
                file => under(file, 'libs/contracts/ports/src/') && isCode(file) && !isTest(file)
            );
            const findings = [];
            for (const file of files) {
                const text = repo.read(file);
                for (const match of text.matchAll(/(?:from\s+|import\s+|require\()['"]([^'"]+)['"]/g)) {
                    const specifier = match[1];
                    if (specifier.startsWith('.')) continue;
                    const name = specifier.startsWith('@')
                        ? specifier.split('/').slice(0, 2).join('/')
                        : specifier.split('/')[0];
                    const tags = byName.get(name);
                    const implementation = tags
                        ? [...tags].some(
                              tag =>
                                  IMPLEMENTATION_TAGS.includes(tag) ||
                                  (tag.startsWith('platform:') && tag !== 'platform:any')
                          )
                        : true;
                    if (implementation) findings.push({ file, line: lineOf(text, match.index), text: specifier });
                }
            }
            return { value: findings.length, findings };
        },
    },
    {
        id: 'A5',
        title: 'runtime ports whose implementation family has a contract test',
        higherIsBetter: true,
        measure(repo) {
            const source = 'libs/contracts/ports/src/runtime.ts';
            const text = repo.files.includes(source) ? repo.read(source) : '';
            const block = /interface RuntimePorts\s*\{([^}]*)\}/.exec(text)?.[1] ?? '';
            const ports = [...block.matchAll(/^\s*(\w+)\??:/gm)].map(match => match[1]);
            const findings = ports.map(port => {
                const family = PORT_FAMILIES[port];
                const tests = family
                    ? repo.files.filter(file => file.startsWith(family) && CONTRACT_TEST.test(file))
                    : [];
                return { text: port, family: family ?? null, contractTests: tests.length };
            });
            const covered = findings.filter(finding => finding.contractTests > 0).length;
            return { value: covered, parts: { covered, ports: ports.length }, findings };
        },
    },
    {
        id: 'A6',
        title: 'feature folders with the same name in apps/web and apps/desktop-web',
        measure(repo) {
            const features = app => {
                const prefix = `apps/${app}/src/app/features/`;
                return new Set(
                    repo.files
                        .filter(file => file.startsWith(prefix))
                        .map(file => file.slice(prefix.length).split('/')[0])
                        .filter(name => name && !name.includes('.'))
                );
            };
            const desktop = features('desktop-web');
            const shared = [...features('web')].filter(name => desktop.has(name)).sort();
            return { value: shared.length, findings: shared.map(name => ({ text: name })) };
        },
    },
    {
        id: 'A7',
        title: 'hand-maintained lists with no consistency test',
        measure(repo) {
            const lists = [];
            for (const file of repo.files.filter(file => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file))) {
                if (!/^\s+paths(?:-ignore)?:/m.test(repo.read(file))) continue;
                const name = path.posix.basename(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                lists.push({
                    text: `path filters in ${file}`,
                    checked: guarded(repo, [new RegExp(name), /paths/]),
                });
            }
            if (repo.files.includes('REVIEW.md')) {
                const globs = [...repo.read('REVIEW.md').matchAll(/^\s*-\s*paths:(.*)$/gm)].flatMap(match =>
                    [...match[1].matchAll(/`([^`]+)`/g)].map(glob => glob[1])
                );
                const dead = globs.filter(glob => !repo.files.some(file => path.posix.matchesGlob(file, glob)));
                lists.push({
                    text: 'paths globs in REVIEW.md',
                    checked: guarded(repo, [/REVIEW\.md/, /matchesGlob|minimatch|picomatch|ls-files/]),
                    globs: globs.length,
                    deadGlobs: dead,
                });
            }
            const jestCopies = repo.files.filter(
                file =>
                    /(?:^|\/)jest\.config\.[cm]?[jt]s$/.test(file) && /['"]\^@chatic\/storage-\(/.test(repo.read(file))
            );
            if (jestCopies.length) {
                lists.push({
                    text: 'storage package regex in jest moduleNameMapper',
                    checked: guarded(repo, [/jest\.config/, /moduleNameMapper/]),
                    copies: jestCopies.length,
                });
            }
            if (repo.files.some(file => /(?:^|\/)tsconfig[^/]*\.json$/.test(file))) {
                lists.push({
                    text: 'tsconfig project references against the nx graph',
                    checked: guarded(repo, [/sync:check/], { workflows: true }),
                });
            }
            const unchecked = lists.filter(list => !list.checked);
            return {
                value: unchecked.length,
                parts: { lists: lists.length, unchecked: unchecked.length },
                findings: lists,
            };
        },
    },
    {
        id: 'A8',
        title: 'retired top-level folders and package names in Markdown (outside docs/adr and changelogs)',
        measure(repo) {
            const dirs = directoriesOf(repo.files);
            const packages = knownPackageNames(repo);
            const docs = repo.files.filter(
                file =>
                    file.endsWith('.md') &&
                    !file.includes('node_modules/') &&
                    !file.startsWith('docs/adr/') &&
                    !/(?:^|\/)CHANGELOG[^/]*\.md$/i.test(file)
            );
            const findings = [];
            for (const file of docs) {
                const lines = repo.read(file).split('\n');
                lines.forEach((line, index) => {
                    if (RETIRED_MENTION.test(proseOf(`${lines[index - 1] ?? ''} ${line}`))) return;
                    for (const match of line.matchAll(/(?<![\w./@-])((?:apps|libs)\/[A-Za-z0-9_.-]+)/g)) {
                        const root = match[1].replace(/[.,:;]+$/, '');
                        if (!dirs.has(root)) findings.push({ file, line: index + 1, text: root });
                    }
                    for (const match of line.matchAll(/@chatic\/[a-z0-9]+(?:-[a-z0-9]+)*(?![a-z0-9(*-])/g)) {
                        if (!packages.has(match[0])) findings.push({ file, line: index + 1, text: match[0] });
                    }
                });
            }
            return { value: findings.length, findings };
        },
    },
    {
        id: 'A9',
        title: 'module-level let in libs/runtime/core/src (non-test)',
        measure(repo) {
            const files = repo.files.filter(
                file => under(file, 'libs/runtime/core/src/') && isCode(file) && !isTest(file)
            );
            const findings = findAll(repo, files, /^(?:export\s+)?let\s[^\n]*/gm);
            return { value: findings.length, findings };
        },
    },
    {
        id: 'A10',
        title: 'lines jscpd finds copied between apps/web and apps/desktop-web (non-test code)',
        measure(repo) {
            const pairs = repo.webDesktopDuplication ? crossPairs(repo.webDesktopDuplication()) : [];
            const lines = pairs.reduce((sum, duplicate) => sum + duplicate.lines, 0);
            return {
                value: lines,
                parts: { clones: pairs.length, lines },
                findings: pairs.map(duplicate => ({
                    file: `${duplicate.firstFile.name}:${duplicate.firstFile.start}`,
                    text: `${duplicate.secondFile.name}:${duplicate.secondFile.start}`,
                    lines: duplicate.lines,
                })),
            };
        },
    },
];

const measureAll = repo =>
    METRICS.map(metric => {
        const result = metric.measure(repo);
        return { id: metric.id, title: metric.title, higherIsBetter: Boolean(metric.higherIsBetter), ...result };
    });

module.exports = { measureAll };
