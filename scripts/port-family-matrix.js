'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PLACEMENT = 'docs/architecture/placement.md';
const ALLOWLIST = 'scripts/port-family-matrix-allowlist.json';
const TEST = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:(?:^|\/)__tests__\/.+\.[cm]?[jt]sx?$)/;

const FAMILIES = [
    {
        family: 'storage',
        root: 'libs/storage/',
        suite: { content: [/\brunKeyValueStoreContract\b/, /\bKEY_VALUE_STORE_CONTRACT_CASES\b/] },
    },
    {
        family: 'db',
        root: 'libs/db/',
        suite: {
            content: [/\brunChatMediaContractCase\b/],
            fileName: [/(?:^|\/)globalCacheSearch\.contract\.test\.[cm]?[jt]sx?$/],
        },
    },
    { family: 'runtime-adapters', root: 'libs/runtime/adapters/', suite: null },
    { family: 'host', root: 'libs/host/', suite: { content: [/\brunHostPortsContract\b/] } },
    { family: 'checkout', root: 'libs/checkout/', suite: null },
    { family: 'push', root: 'libs/push/', suite: null },
];

const trackedFiles = (root = ROOT) =>
    execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
        .split('\0')
        .filter(file => file && fs.existsSync(path.join(root, file)));

const projectsOf = (files, read) =>
    files
        .filter(file => /^(?:apps|libs)\/.+\/project\.json$/.test(file) && !file.includes('node_modules/'))
        .map(file => {
            const json = JSON.parse(read(file));
            return { name: json.name, dir: `${path.posix.dirname(file)}/`, tags: json.tags ?? [] };
        });

const familyOf = dir => FAMILIES.find(family => dir.startsWith(family.root)) ?? null;

const runsSuite = (suite, file, text) =>
    (suite.fileName ?? []).some(pattern => pattern.test(file)) ||
    (suite.content ?? []).some(pattern => pattern.test(text));

const importsPackage = (name, text) =>
    new RegExp(`['"]${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:/[^'"]*)?['"]`).test(text);

const matrix = ({ files, read }) => {
    const projects = projectsOf(files, read);
    const tests = files.filter(
        file => /^(?:apps|libs)\//.test(file) && TEST.test(file) && !file.includes('node_modules/')
    );
    const text = new Map();
    const textOf = file => {
        if (!text.has(file)) text.set(file, read(file));
        return text.get(file);
    };
    const rows = [];
    for (const project of projects) {
        const family = familyOf(project.dir);
        if (!family) continue;
        const platforms = project.tags.filter(tag => tag.startsWith('platform:'));
        const layer = project.tags.find(tag => tag.startsWith('layer:')) ?? null;
        const suiteTests = family.suite
            ? tests.filter(file => {
                  const own = file.startsWith(project.dir);
                  if (!own && !file.startsWith(family.root)) return false;
                  const body = textOf(file);
                  if (!runsSuite(family.suite, file, body)) return false;
                  return own || importsPackage(project.name, body);
              })
            : [];
        rows.push({ name: project.name, dir: project.dir, family: family.family, layer, platforms, suiteTests });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
};

const adaptersOutsideFamilies = ({ files, read }) =>
    projectsOf(files, read)
        .filter(project => project.tags.includes('layer:adapter') && !familyOf(project.dir))
        .map(project => project.name)
        .sort();

const placementFamilies = markdown => {
    const section = markdown.split(/^## Port families$/m)[1]?.split(/^## /m)[0] ?? '';
    const rows = section.split('\n').filter(line => /^\|\s*[^-\s|]/.test(line) && !/^\|\s*Port\s*\|/.test(line));
    return rows.map(row => {
        const cells = row
            .split('|')
            .slice(1, -1)
            .map(cell => cell.trim());
        const link = /\]\(\.\.\/\.\.\/(libs\/[^)]*?)README\.md\)/.exec(cells[2] ?? '');
        return { root: link ? link[1] : null, noSuite: /^none yet\b/i.test(cells[3] ?? '') };
    });
};

const readAllowlist = text => {
    const json = JSON.parse(text);
    return { families: json.families ?? [], packages: json.packages ?? [] };
};

const allowlistAt = (ref, root = ROOT) => {
    try {
        const base = execFileSync('git', ['merge-base', ref, 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
        return readAllowlist(
            execFileSync('git', ['show', `${base}:${ALLOWLIST}`], {
                cwd: root,
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'ignore'],
            })
        );
    } catch {
        return null;
    }
};

const gaps = (rows, allowlist) => {
    const allowedFamilies = new Set(allowlist.families.map(entry => entry.family));
    const allowedPackages = new Set(allowlist.packages.map(entry => entry.name));
    const missing = [];
    const stale = [];
    for (const row of rows) {
        const family = FAMILIES.find(item => item.family === row.family);
        const allowed = allowedFamilies.has(row.family) || allowedPackages.has(row.name);
        if (family.suite && !row.suiteTests.length && !allowed) {
            missing.push(
                `${row.name} (${row.family}, ${row.platforms.join(' ') || 'no platform tag'}): no test runs the ${row.family} contract suite`
            );
        }
    }
    for (const name of allowedPackages) {
        const row = rows.find(item => item.name === name);
        if (!row) stale.push(`${name}: allow-listed but not a package of any port family`);
        else if (!FAMILIES.find(item => item.family === row.family).suite) {
            stale.push(`${name}: allow-listed one by one, but its family ${row.family} has no suite`);
        } else if (row.suiteTests.length) {
            stale.push(`${name}: runs the suite now (${row.suiteTests[0]}); remove it from the allow-list`);
        }
    }
    for (const name of allowedFamilies) {
        const family = FAMILIES.find(item => item.family === name);
        if (!family) stale.push(`${name}: allow-listed family that FAMILIES does not name`);
        else if (family.suite) stale.push(`${name}: has a suite now; remove the family from the allow-list`);
    }
    return { missing, stale };
};

const grown = (current, base) => {
    if (!base) return [];
    const before = {
        families: new Set(base.families.map(entry => entry.family)),
        packages: new Set(base.packages.map(entry => entry.name)),
    };
    return [
        ...current.families.filter(entry => !before.families.has(entry.family)).map(entry => `family ${entry.family}`),
        ...current.packages.filter(entry => !before.packages.has(entry.name)).map(entry => `package ${entry.name}`),
    ];
};

module.exports = {
    ROOT,
    PLACEMENT,
    ALLOWLIST,
    FAMILIES,
    trackedFiles,
    matrix,
    adaptersOutsideFamilies,
    placementFamilies,
    readAllowlist,
    allowlistAt,
    gaps,
    grown,
};
