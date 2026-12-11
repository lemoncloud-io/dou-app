const { tagName, parseTag, compareVersions } = require('./tags');

function currentProd(releases, app, parse = parseTag) {
    const prod = releases
        .filter(release => !release.isDraft && !release.isPrerelease)
        .map(release => parse(release.tagName))
        .filter(parsed => parsed && parsed.app === app && parsed.env === 'prod')
        .sort((a, b) => compareVersions(a.version, b.version));
    return prod.length ? prod[prod.length - 1] : null;
}

function checkProd({ target, rollback = false, tagShas, devStatus, releases, parse = parseTag, strict = false }) {
    if (target.env !== 'prod') throw new Error(`the prod guard checks prod tags only (got ${target.tag})`);
    const failures = [];
    const devTag = tagName(target.app, 'dev', target.version);
    const devSha = tagShas[devTag];
    const prodSha = tagShas[target.tag];

    if (!devSha) {
        failures.push(`paired dev tag ${devTag} does not exist`);
    } else if (devSha !== prodSha) {
        failures.push(`${target.tag} (${short(prodSha)}) and ${devTag} (${short(devSha)}) point at different commits`);
    }

    if (devSha) {
        if (devStatus === null || devStatus === undefined) {
            failures.push(`${devTag} has no dev release recording its deploy`);
        } else if (devStatus !== 'success') {
            failures.push(`the dev deploy of ${devTag} is recorded as ${devStatus}`);
        }
    }

    const live = currentProd(releases, target.app, parse);
    const order = live ? compareVersions(target.version, live.version) : 1;
    if (order < 0 && !rollback) {
        failures.push(
            strict
                ? `${target.version} is lower than the current prod ${live.version} (${live.tag})`
                : `${target.version} is lower than the current prod ${live.version} (${live.tag}); rerun with rollback=true to go back on purpose`
        );
    } else if (order === 0 && strict) {
        failures.push(`${target.version} is already the current prod (${live.tag}); release a higher version`);
    }

    return { ok: failures.length === 0, failures, devTag, currentProd: live ? live.tag : null };
}

function short(sha) {
    return sha ? sha.slice(0, 9) : 'missing';
}

module.exports = { checkProd, currentProd };
