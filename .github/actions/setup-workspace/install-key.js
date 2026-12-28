#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT_FILES = ['.nvmrc', 'yarn.lock', '.github/actions/setup-workspace/action.yml'];
const CONFIG_FILES = ['.npmrc', '.yarnrc', '.yarnrc.yml'];
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepublish', 'prepare'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

const isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

const expand = (root, pattern) =>
    pattern.split('/').reduce(
        (dirs, segment) => {
            if (segment !== '*') {
                if (/[*?[\]{}()!]/.test(segment)) {
                    throw new Error(`install-key: cannot expand the workspace "${pattern}"`);
                }
                return dirs.map(dir => path.posix.join(dir, segment));
            }
            return dirs.flatMap(dir =>
                fs.existsSync(path.join(root, dir))
                    ? fs
                          .readdirSync(path.join(root, dir), { withFileTypes: true })
                          .filter(entry => entry.isDirectory() && entry.name !== 'node_modules')
                          .map(entry => path.posix.join(dir, entry.name))
                    : []
            );
        },
        ['']
    );

const workspacePatterns = root => {
    const { workspaces } = readJson(path.join(root, 'package.json'));
    if (!Array.isArray(workspaces)) throw new Error('install-key: the root package.json has no workspaces array');
    return workspaces;
};

const readManifests = root => {
    const dirs = workspacePatterns(root).flatMap(pattern => expand(root, pattern));
    return ['', ...new Set(dirs)]
        .filter(dir => isFile(path.join(root, dir, 'package.json')))
        .sort()
        .map(dir => ({ dir, manifest: readJson(path.join(root, dir, 'package.json')) }));
};

const requestedByRange = manifests =>
    new Set(
        manifests.flatMap(({ manifest }) =>
            [...DEPENDENCY_FIELDS, 'resolutions'].flatMap(field =>
                Object.entries(manifest[field] ?? {})
                    .filter(([, range]) => range !== '*')
                    .map(([name]) => name.replace(/^.*\*\*\//, ''))
            )
        )
    );

const listFiles = (root, dir) =>
    fs.existsSync(path.join(root, dir))
        ? fs
              .readdirSync(path.join(root, dir), { withFileTypes: true, recursive: true })
              .filter(entry => entry.isFile())
              .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
        : [];

const scriptFiles = (root, { dir, manifest }) =>
    INSTALL_SCRIPTS.flatMap(name => (manifest.scripts?.[name] ?? '').split(/[\s'"`;&|()]+/))
        .filter(Boolean)
        .map(word => path.posix.join(dir, word))
        .filter(file => !file.startsWith('..') && isFile(path.join(root, file)));

const installInputs = root => {
    const manifests = readManifests(root);
    const requested = requestedByRange(manifests);
    const files = [
        ...ROOT_FILES,
        ...manifests.flatMap(({ dir }) => CONFIG_FILES.map(name => path.posix.join(dir, name))),
        ...manifests.flatMap(entry => scriptFiles(root, entry)),
        ...manifests.flatMap(({ dir }) => listFiles(root, path.posix.join(dir, 'patches'))),
    ].filter(file => isFile(path.join(root, file)));
    return {
        manifests: manifests.map(({ dir, manifest }) => {
            const { version, ...rest } = manifest;
            const ignored = RELEASE_VERSION.test(version ?? '') && !requested.has(manifest.name);
            return [dir, ignored ? rest : { ...rest, version: version ?? null }];
        }),
        files: [...new Set(files)].sort().map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]),
    };
};

const libc = () => process.report.getReport().header.glibcVersionRuntime ?? 'none';

const installKey = (root, { platform = process.platform, arch = process.arch, glibc = libc() } = {}) => {
    const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify(installInputs(root)))
        .digest('hex');
    return `${platform}-${arch}-glibc${glibc}-${hash}`;
};

const installPaths = root => ['node_modules', ...workspacePatterns(root).map(pattern => `${pattern}/node_modules`)];

if (require.main === module) {
    const root = process.cwd();
    const output = [`key=${installKey(root)}`, 'paths<<INSTALL_PATHS', ...installPaths(root), 'INSTALL_PATHS', ''].join(
        '\n'
    );
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, output);
    process.stdout.write(output);
}

module.exports = { installKey, installPaths };
