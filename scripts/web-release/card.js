const { appOf } = require('./apps');

const ENV_LABELS = { dev: '개발', prod: 'PROD' };
const KIND_LABELS = {
    'cut (manual)': '수동',
    'cut (scheduled)': '예약',
    'tag push': '태그 push',
    redeploy: '재배포',
    rollback: '롤백',
};

function mrkdwn(text) {
    return { type: 'mrkdwn', text };
}

function card({ target, status, kind, actor, sha, repo, runUrl, releaseUrl }) {
    const { label, urls } = appOf(target.app);
    const ok = status === 'success';
    const envLabel = ENV_LABELS[target.env];
    const header = ok
        ? `:dou: DoU ${label} ${envLabel} 배포 완료`
        : `:x: DoU ${label} ${envLabel} 배포 ${status === 'cancelled' ? '취소' : '실패'}`;
    const server = `<${urls[target.env]}|${envLabel} 서버>`;
    return [
        { type: 'header', text: { type: 'plain_text', text: header, emoji: true } },
        {
            type: 'section',
            fields: [
                mrkdwn(`*${label}* ${server} \`v${target.version}\``),
                mrkdwn(`*실행*\n${KIND_LABELS[kind] || kind} by *${actor}*`),
            ],
        },
        { type: 'divider' },
        {
            type: 'section',
            fields: [
                mrkdwn(`*태그*\n${releaseUrl ? `<${releaseUrl}|\`${target.tag}\`>` : `\`${target.tag}\``}`),
                mrkdwn(`*커밋*\n<https://github.com/${repo}/commit/${sha}|\`${sha.slice(0, 9)}\`>`),
            ],
        },
        { type: 'context', elements: [mrkdwn(`<${runUrl}|View Actions>`)] },
    ];
}

module.exports = { card, KIND_LABELS };
