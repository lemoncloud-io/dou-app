#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { appOf } = require('./apps');
const { parseRef, parseTag, tagName, tagPrefix, tagsFor, previousTag } = require('./tags');
const { readRange, basisCommits } = require('./commits');
const { checkProd } = require('./guard');
const release = require('./release');
const { card } = require('./card');

function run(command, args, { allowFail = false } = {}) {
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (result.status !== 0) {
        if (allowFail) return null;
        throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
    }
    return result.stdout.trim();
}

const defaultDeps = {
    git: (args, options) => run('git', args, options),
    gh: (args, options) => run('gh', args, options),
};

function parseArgs(argv) {
    const [command, ...rest] = argv;
    const options = {};
    for (let i = 0; i < rest.length; i += 2) {
        if (!rest[i].startsWith('--')) throw new Error(`unexpected argument "${rest[i]}"`);
        options[rest[i].slice(2)] = rest[i + 1] === undefined ? '' : rest[i + 1];
    }
    return { command, options };
}

function required(options, ...names) {
    for (const name of names) {
        if (!options[name]) throw new Error(`--${name} is required`);
    }
}

function targetOf(tag, product) {
    const parsed = parseTag(tag, product);
    if (!parsed) throw new Error(`"${tag}" is not a ${product || 'web'} release tag`);
    return parsed;
}

function listTags(deps, app, env, mergedInto) {
    const merged = mergedInto ? ['--merged', mergedInto] : [];
    return (deps.git(['tag', '--list', ...merged, `${tagPrefix(app, env)}*`]) || '').split('\n').filter(Boolean);
}

function readRelease(deps, tag) {
    const out = deps.gh(['release', 'view', tag, '--json', 'body,url,isPrerelease'], { allowFail: true });
    return out ? JSON.parse(out) : null;
}

function resolve(options) {
    const target = parseRef(options.ref);
    return {
        app: target.app,
        env: target.env,
        version: target.version,
        tag: target.tag,
        prefix: appOf(target.app).envPrefix,
        stage: target.env.toUpperCase(),
    };
}

function productTag(options) {
    required(options, 'ref', 'product');
    const target = parseRef(options.ref, options.product);
    return { env: target.env, version: target.version, tag: target.tag };
}

function latestTag(options, deps) {
    required(options, 'app', 'env');
    const tags = tagsFor(listTags(deps, options.app, options.env, options.merged), options.app, options.env);
    return tags.length ? tags[tags.length - 1].tag : '';
}

function guard(options, deps) {
    required(options, 'tag');
    const product = options.product || undefined;
    const target = targetOf(options.tag, product);
    const devTag = tagName(target.app, 'dev', target.version);
    const shaOf = tag =>
        deps.git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`], { allowFail: true });
    const devRelease = readRelease(deps, devTag);
    const releases = JSON.parse(
        deps.gh(['release', 'list', '--limit', '1000', '--json', 'tagName,isPrerelease,isDraft']) || '[]'
    );
    return checkProd({
        target,
        rollback: options.rollback === 'true',
        strict: options.strict === 'true',
        product,
        tagShas: { [devTag]: shaOf(devTag), [target.tag]: shaOf(target.tag) },
        devStatus: devRelease ? release.parseStatus(devRelease.body, options.marker || undefined) : null,
        releases,
    });
}

function kindOf(options, deps) {
    const message = deps.git(['for-each-ref', '--format=%(contents)', `refs/tags/${options.tag}`], { allowFail: true });
    const tagged = release.parseTagMessage(message || '');
    return {
        kind: release.deployKind({
            event: options.event,
            rollback: options.rollback === 'true',
            tagTrigger: tagged.trigger,
        }),
        actor: options.event === 'push' && tagged.by ? tagged.by : options.actor,
    };
}

function publish(options, deps) {
    required(options, 'tag', 'status', 'event', 'actor', 'sha', 'repo', 'run-url');
    const target = targetOf(options.tag);
    const { kind, actor } = kindOf(options, deps);
    const deployedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const row = release.deployRow({
        deployedAt,
        kind,
        actor,
        runUrl: options['run-url'],
        sha: options.sha,
        status: options.status,
    });
    const existing = readRelease(deps, target.tag);
    let body;
    if (existing) {
        body = release.appendDeploy(existing.body, { row, status: options.status });
    } else {
        const previous = previousTag(listTags(deps, target.app, target.env, `refs/tags/${target.tag}`), target);
        const basis = basisCommits(
            target.app,
            readRange(previous, `refs/tags/${target.tag}`, args => deps.git(args))
        );
        const devRelease = target.env === 'prod' ? readRelease(deps, tagName(target.app, 'dev', target.version)) : null;
        body = release.releaseBody({
            target,
            repo: options.repo,
            row,
            status: options.status,
            previousTag: previous,
            basis,
            devReleaseUrl: devRelease ? devRelease.url : null,
        });
    }
    const prerelease = target.env === 'dev' || (options.status !== 'success' && (!existing || existing.isPrerelease));
    const notesFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-release-')), 'body.md');
    fs.writeFileSync(notesFile, body);
    const flags = ['--notes-file', notesFile, `--prerelease=${prerelease}`, '--latest=false'];
    if (existing) {
        deps.gh(['release', 'edit', target.tag, ...flags]);
    } else {
        deps.gh(['release', 'create', target.tag, '--verify-tag', '--title', release.releaseTitle(target), ...flags]);
    }
    const view = readRelease(deps, target.tag);
    return { url: view ? view.url : '', kind, actor };
}

function cardBlocks(options) {
    required(options, 'tag', 'status', 'kind', 'actor', 'sha', 'repo', 'run-url');
    return card({
        target: targetOf(options.tag),
        status: options.status,
        kind: options.kind,
        actor: options.actor,
        sha: options.sha,
        repo: options.repo,
        runUrl: options['run-url'],
        releaseUrl: options['release-url'],
    });
}

function outputLines(values) {
    return Object.entries(values)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
}

function main(argv, deps = defaultDeps, write = text => process.stdout.write(`${text}\n`)) {
    const { command, options } = parseArgs(argv);
    switch (command) {
        case 'resolve':
            write(outputLines(resolve(options)));
            return 0;
        case 'product-tag':
            write(outputLines(productTag(options)));
            return 0;
        case 'latest-tag':
            write(latestTag(options, deps));
            return 0;
        case 'cut-message':
            required(options, 'app', 'version', 'trigger', 'actor');
            write(
                release.tagMessage({
                    app: options.app,
                    env: 'dev',
                    version: options.version,
                    trigger: options.trigger,
                    actor: options.actor,
                })
            );
            return 0;
        case 'guard': {
            const result = guard(options, deps);
            if (result.ok) {
                write(`Guard passed for ${options.tag}: ${result.devTag} on the same commit, dev deploy succeeded.`);
                return 0;
            }
            write(`Guard stopped ${options.tag}:\n${result.failures.map(failure => `- ${failure}`).join('\n')}`);
            return 1;
        }
        case 'release': {
            const result = publish(options, deps);
            write(outputLines({ url: result.url, kind: result.kind, actor: result.actor }));
            return 0;
        }
        case 'card':
            write(JSON.stringify(cardBlocks(options)));
            return 0;
        default:
            throw new Error(`unknown command "${command}"`);
    }
}

if (require.main === module) {
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (error) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    }
}

module.exports = { main, parseArgs, resolve, guard, publish, kindOf };
