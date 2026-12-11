const { APP_NAMES, ENVS } = require('./apps');

const TAG_PATTERN = new RegExp(`^(${APP_NAMES.join('|')})-(${ENVS.join('|')})-v(\\d+\\.\\d+\\.\\d+)$`);
const TAG_REF_PREFIX = 'refs/tags/';

function tagName(app, env, version) {
    return `${app}-${env}-v${version}`;
}

function tagPrefix(app, env) {
    return `${app}-${env}-v`;
}

function parseTag(name) {
    const match = TAG_PATTERN.exec(name || '');
    if (!match) return null;
    return { tag: name, app: match[1], env: match[2], version: match[3] };
}

const PRODUCT_NAME = /^[a-z][a-z0-9-]*$/;

function parseProductTag(name, product) {
    if (!PRODUCT_NAME.test(product || '')) throw new Error(`"${product || ''}" is not a product name`);
    const match = new RegExp(`^${product}-(${ENVS.join('|')})-v(\\d+\\.\\d+\\.\\d+)$`).exec(name || '');
    return match ? { tag: name, app: product, env: match[1], version: match[2] } : null;
}

function parseRef(ref) {
    if (!ref || !ref.startsWith(TAG_REF_PREFIX)) {
        throw new Error(`web-release runs on a tag ref (refs/tags/<app>-<env>-v<version>), got "${ref || ''}"`);
    }
    const name = ref.slice(TAG_REF_PREFIX.length);
    const parsed = parseTag(name);
    if (!parsed) {
        throw new Error(`"${name}" is not a web release tag (<${APP_NAMES.join('|')}>-<dev|prod>-v<x.y.z>)`);
    }
    return parsed;
}

function compareVersions(a, b) {
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let i = 0; i < 3; i += 1) {
        if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
    }
    return 0;
}

function tagsFor(names, app, env) {
    return names
        .map(parseTag)
        .filter(parsed => parsed && parsed.app === app && parsed.env === env)
        .sort((a, b) => compareVersions(a.version, b.version));
}

function previousTag(names, current) {
    const older = tagsFor(names, current.app, current.env).filter(
        parsed => compareVersions(parsed.version, current.version) < 0
    );
    return older.length ? older[older.length - 1].tag : null;
}

module.exports = {
    TAG_PATTERN,
    tagName,
    tagPrefix,
    parseTag,
    parseProductTag,
    parseRef,
    compareVersions,
    tagsFor,
    previousTag,
};
