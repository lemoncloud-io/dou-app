const { tagName, parseTag, compareVersions } = require('./tags');

function currentProd(releases, app, product) {
    const prod = releases
        .filter(release => !release.isDraft && !release.isPrerelease)
        .map(release => parseTag(release.tagName, product))
        .filter(parsed => parsed && parsed.app === app && parsed.env === 'prod')
        .sort((a, b) => compareVersions(a.version, b.version));
    return prod.length ? prod[prod.length - 1] : null;
}

function checkProd({ target, rollback = false, strict = false, product, tagShas, devStatus, releases }) {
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

    const live = currentProd(releases, target.app, product);
    const order = live ? compareVersions(target.version, live.version) : 1;
    if (strict && order <= 0) {
        failures.push(`${target.version} is not higher than the current prod ${live.version} (${live.tag})`);
    } else if (order < 0 && !rollback) {
        failures.push(
            `${target.version} is lower than the current prod ${live.version} (${live.tag}); rerun with rollback=true to go back on purpose`
        );
    }

    return { ok: failures.length === 0, failures, devTag, currentProd: live ? live.tag : null };
}

function short(sha) {
    return sha ? sha.slice(0, 9) : 'missing';
}

module.exports = { checkProd, currentProd };
