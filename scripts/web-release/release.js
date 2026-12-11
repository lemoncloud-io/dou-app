const { appOf } = require('./apps');
const { tagName } = require('./tags');

const STATUS_MARKER = /^<!-- web-release status=([a-z]+) -->$/m;
const TABLE_HEAD = ['| Deployed | Kind | By | Run | Commit | Status |', '| --- | --- | --- | --- | --- | --- |'];
const STATUSES = ['success', 'failure', 'cancelled'];
const TRIGGERS = ['manual', 'scheduled'];
const NOTES_LIMIT = 200;

function releaseTitle({ app, env, version }) {
    const { title } = appOf(app);
    return env === 'dev' ? `${title} ${version} (dev)` : `${title} ${version}`;
}

function statusMarker(status) {
    return `<!-- web-release status=${status} -->`;
}

function unixLines(body) {
    return (body || '').replace(/\r\n/g, '\n');
}

function statusMarkerPattern(workflow) {
    return new RegExp(`^<!-- ${workflow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} status=([a-z]+) -->$`, 'm');
}

function parseStatus(body, workflow) {
    const pattern = workflow ? statusMarkerPattern(workflow) : STATUS_MARKER;
    const match = pattern.exec(unixLines(body));
    return match ? match[1] : null;
}

function normaliseStatus(status) {
    return STATUSES.includes(status) ? status : 'failure';
}

function tagMessage({ app, env, version, trigger, actor }) {
    if (!TRIGGERS.includes(trigger)) throw new Error(`trigger must be ${TRIGGERS.join(' or ')} (got "${trigger}")`);
    return [
        releaseTitle({ app, env, version }),
        '',
        `app: ${app}`,
        `env: ${env}`,
        `trigger: ${trigger}`,
        `by: ${actor}`,
    ].join('\n');
}

function parseTagMessage(message) {
    const field = name => {
        const match = new RegExp(`^${name}: (.*)$`, 'm').exec(message || '');
        return match ? match[1].trim() : null;
    };
    return { trigger: field('trigger'), by: field('by') };
}

function deployKind({ event, rollback, tagTrigger }) {
    if (event === 'workflow_dispatch') return rollback ? 'rollback' : 'redeploy';
    if (tagTrigger === 'scheduled') return 'cut (scheduled)';
    if (tagTrigger === 'manual') return 'cut (manual)';
    return 'tag push';
}

function deployRow({ deployedAt, kind, actor, runUrl, sha, status }) {
    return `| ${deployedAt} | ${kind} | ${actor} | [run](${runUrl}) | \`${sha.slice(0, 9)}\` | ${normaliseStatus(status)} |`;
}

function notesSection(basis, repo) {
    if (basis.length === 0) return ['No commits touched this app in the range.'];
    const shown = basis.slice(0, NOTES_LIMIT);
    const more = basis.length - shown.length;
    const lines = shown.map(
        ({ sha, subject }) => `- ${subject} ([${sha.slice(0, 9)}](https://github.com/${repo}/commit/${sha}))`
    );
    return more > 0 ? [...lines, `- …and ${more} more; see the compare link below.`] : lines;
}

function releaseBody({ target, repo, row, status, previousTag, basis, devReleaseUrl }) {
    const compare = previousTag
        ? `[${previousTag}...${target.tag}](https://github.com/${repo}/compare/${previousTag}...${target.tag})`
        : `No earlier ${target.env} tag for ${target.app}.`;
    return [
        statusMarker(normaliseStatus(status)),
        ...TABLE_HEAD,
        row,
        '',
        ...(target.env === 'prod'
            ? [
                  '## Dev release',
                  '',
                  devReleaseUrl ? `[${tagName(target.app, 'dev', target.version)}](${devReleaseUrl})` : '-',
                  '',
              ]
            : []),
        `## Notes since ${previousTag || 'the start'}`,
        '',
        ...notesSection(basis, repo),
        '',
        '## Changes',
        '',
        compare,
        '',
    ].join('\n');
}

function appendDeploy(body, { row, status }) {
    const text = unixLines(body);
    const marker = statusMarker(normaliseStatus(status));
    const withMarker = STATUS_MARKER.test(text) ? text.replace(STATUS_MARKER, marker) : `${marker}\n${text}`;
    const lines = withMarker.split('\n');
    const head = lines.indexOf(TABLE_HEAD[1]);
    if (head === -1) {
        lines.splice(lines.indexOf(marker) + 1, 0, ...TABLE_HEAD, row, '');
        return lines.join('\n');
    }
    let last = head;
    while (last + 1 < lines.length && lines[last + 1].startsWith('| ')) last += 1;
    lines.splice(last + 1, 0, row);
    return lines.join('\n');
}

module.exports = {
    NOTES_LIMIT,
    STATUSES,
    TRIGGERS,
    releaseTitle,
    statusMarker,
    parseStatus,
    tagMessage,
    parseTagMessage,
    deployKind,
    deployRow,
    releaseBody,
    appendDeploy,
};
