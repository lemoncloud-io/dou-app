import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const SEMVER = /^\d+\.\d+\.\d+$/;
const PLATFORMS = ['darwin-aarch64', 'windows-x86_64'];

const fail = message => {
    process.stderr.write(`release-files: ${message}\n`);
    process.exit(1);
};

const only = (dir, test, what) => {
    let names;
    try {
        names = readdirSync(dir).filter(name => test(name));
    } catch {
        fail(`${dir} does not exist; was the ${what} built?`);
    }
    if (names.length !== 1) fail(`expected one ${what} in ${dir}, found ${names.length}: ${names.join(', ')}`);
    return join(dir, names[0]);
};

const slugOf = stage => {
    if (stage === 'prod') return 'DoU';
    if (stage === 'dev') return 'DoU-Dev';
    return fail(`stage must be prod or dev, not ${stage}`);
};

const archOf = arch => ({ arm64: 'aarch64', x64: 'x86_64' })[arch] ?? fail(`unsupported architecture ${arch}`);

const collect = ({ bundleDir, outDir, stage, version, platform = process.platform, arch = process.arch }) => {
    if (!SEMVER.test(version)) fail(`version must be MAJOR.MINOR.PATCH, not ${version}`);
    const slug = slugOf(stage);
    const cpu = archOf(arch);
    mkdirSync(outDir, { recursive: true });
    const copy = (from, name) => {
        copyFileSync(from, join(outDir, name));
        return name;
    };

    let key;
    let archive;
    let signature;
    if (platform === 'darwin') {
        key = `darwin-${cpu}`;
        const dmg = only(join(bundleDir, 'dmg'), name => name.endsWith('.dmg'), '.dmg');
        copy(dmg, `${slug}_${version}_macos-${cpu}.dmg`);
        const tar = only(join(bundleDir, 'macos'), name => name.endsWith('.app.tar.gz'), 'updater archive');
        archive = copy(tar, `${slug}_${version}_macos-${cpu}.app.tar.gz`);
        signature = `${tar}.sig`;
    } else if (platform === 'win32') {
        key = `windows-${cpu}`;
        const exe = only(join(bundleDir, 'nsis'), name => name.endsWith('-setup.exe'), 'NSIS installer');
        archive = copy(exe, `${slug}_${version}_windows-${cpu === 'x86_64' ? 'x64' : cpu}-setup.exe`);
        signature = `${exe}.sig`;
    } else {
        fail(`no release files for ${platform}`);
    }

    let signatureText;
    try {
        signatureText = readFileSync(signature, 'utf8').trim();
    } catch {
        fail(`${basename(signature)} is missing: build with TAURI_SIGNING_PRIVATE_KEY and createUpdaterArtifacts`);
    }
    if (!signatureText) fail(`${basename(signature)} is empty`);
    copy(signature, `${archive}.sig`);
    const fragment = { platform: key, file: archive, signature: signatureText };
    writeFileSync(join(outDir, `updater-${key}.json`), `${JSON.stringify(fragment, null, 4)}\n`);
    return fragment;
};

const fragmentsIn = dir =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return fragmentsIn(path);
        return /^updater-.+\.json$/.test(name) ? [JSON.parse(readFileSync(path, 'utf8'))] : [];
    });

const feed = ({ dir, version, baseUrl, notes = '', required = PLATFORMS, now = new Date() }) => {
    if (!SEMVER.test(version)) fail(`version must be MAJOR.MINOR.PATCH, not ${version}`);
    if (!/^https:\/\/\S+[^/]$/.test(baseUrl)) fail(`base url must be https and must not end with /: ${baseUrl}`);
    const platforms = {};
    for (const { platform, file, signature } of fragmentsIn(dir)) {
        if (platforms[platform]) fail(`two updater files for ${platform}`);
        platforms[platform] = { signature, url: `${baseUrl}/${encodeURIComponent(file)}` };
    }
    const missing = required.filter(platform => !platforms[platform]);
    if (missing.length > 0) fail(`no updater file for ${missing.join(', ')}`);
    return { version, notes, pub_date: now.toISOString(), platforms };
};

const main = () => {
    const [command, ...rest] = process.argv.slice(2);
    const { values } = parseArgs({
        args: rest,
        options: {
            'bundle-dir': { type: 'string' },
            out: { type: 'string' },
            dir: { type: 'string' },
            stage: { type: 'string' },
            version: { type: 'string' },
            'base-url': { type: 'string' },
            notes: { type: 'string', default: '' },
        },
    });
    const need = name => values[name] ?? fail(`--${name} is required`);
    if (command === 'collect') {
        const fragment = collect({
            bundleDir: resolve(need('bundle-dir')),
            outDir: resolve(need('out')),
            stage: need('stage'),
            version: need('version'),
        });
        process.stdout.write(`${fragment.platform}: ${fragment.file}\n`);
    } else if (command === 'feed') {
        const out = resolve(need('out'));
        const latest = feed({
            dir: resolve(need('dir')),
            version: need('version'),
            baseUrl: need('base-url'),
            notes: values.notes,
        });
        writeFileSync(out, `${JSON.stringify(latest, null, 4)}\n`);
        process.stdout.write(`${out}: ${Object.keys(latest.platforms).join(', ')}\n`);
    } else {
        fail(
            'usage: release-files.mjs collect --bundle-dir <dir> --out <dir> --stage <prod|dev> --version <x.y.z>\n' +
                '       release-files.mjs feed --dir <dir> --out <latest.json> --version <x.y.z> --base-url <url> [--notes <text>]'
        );
    }
};

main();
