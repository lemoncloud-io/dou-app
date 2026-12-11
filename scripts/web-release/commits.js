const { spawnSync } = require('child_process');

const { appOf, touchesApp } = require('./apps');

const CONVENTIONAL = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/i;
const RECORD_SEPARATOR = '\x1e';
const FIELD_SEPARATOR = '\x1f';
const BUMP_LEVELS = ['patch', 'minor', 'major'];

function parseSubject(subject, body = '') {
    const cleaned = subject.replace(/\s*\(#\d+\)$/, '').trim();
    const match = CONVENTIONAL.exec(cleaned);
    if (!match) return { type: null, scopes: [], breaking: /BREAKING CHANGE/.test(body), message: cleaned };
    return {
        type: match[1].toLowerCase(),
        scopes: (match[2] || '')
            .split(',')
            .map(scope => scope.trim().toLowerCase())
            .filter(Boolean),
        breaking: Boolean(match[3]) || /BREAKING CHANGE/.test(body),
        message: match[4].trim(),
    };
}

function parseLog(output) {
    return output
        .split(RECORD_SEPARATOR)
        .map(record => record.replace(/^\n+/, ''))
        .filter(Boolean)
        .map(record => {
            const [sha, subject, body, rest = ''] = record.split(FIELD_SEPARATOR);
            return {
                sha,
                subject,
                body: (body || '').trim(),
                files: rest
                    .split('\n')
                    .map(line => line.trim())
                    .filter(Boolean),
            };
        });
}

function readRange(from, to, git = defaultGit) {
    const range = from ? `${from}..${to}` : to;
    const format = `${RECORD_SEPARATOR}%H${FIELD_SEPARATOR}%s${FIELD_SEPARATOR}%b${FIELD_SEPARATOR}`;
    return parseLog(git(['log', '--no-merges', '--reverse', '--name-only', `--format=${format}`, range]));
}

function defaultGit(args) {
    const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout;
}

function scopedToApp(parsed, app) {
    return parsed.scopes.length === 0 || parsed.scopes.some(scope => appOf(app).scopes.includes(scope));
}

function basisCommits(app, commits) {
    return commits
        .filter(commit => touchesApp(app, commit.files))
        .map(commit => ({ ...commit, parsed: parseSubject(commit.subject, commit.body) }));
}

function releaseType(app, basis) {
    if (basis.length === 0) return null;
    let level = 'patch';
    for (const { parsed } of basis) {
        if (!scopedToApp(parsed, app)) continue;
        if (parsed.breaking) return 'major';
        if (parsed.type === 'feat') level = 'minor';
    }
    return level;
}

function incrementVersion(version, level) {
    const [major, minor, patch] = version.split('.').map(Number);
    if (level === 'major') return `${major + 1}.0.0`;
    if (level === 'minor') return `${major}.${minor + 1}.0`;
    if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
    throw new Error(`unknown bump level "${level}"`);
}

function planBump({ app, version, commits, bump = 'auto' }) {
    if (bump !== 'auto' && !BUMP_LEVELS.includes(bump)) {
        throw new Error(`bump must be auto, ${BUMP_LEVELS.join(', ')} (got "${bump}")`);
    }
    const basis = basisCommits(app, commits);
    const proposed = releaseType(app, basis);
    const level = basis.length === 0 ? null : bump === 'auto' ? proposed : bump;
    return {
        app,
        oldVersion: version,
        newVersion: level ? incrementVersion(version, level) : null,
        level,
        proposed,
        basis: basis.map(({ sha, subject }) => ({ sha, subject })),
    };
}

module.exports = {
    BUMP_LEVELS,
    parseSubject,
    parseLog,
    readRange,
    basisCommits,
    releaseType,
    incrementVersion,
    planBump,
};
