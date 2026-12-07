import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '환경',
        lead: '어떤 웹을 어느 서버로 띄우는지 정해요.',
        stage: 'Stage',
        stageNote: stage =>
            `이 빌드는 ${stage} 서버를 써요. Stage는 빌드나 DOU_STAGE로 정하고, 여기서는 바꾸지 않아요.`,
        source: '소스',
        now: '지금',
        kinds: { default: '배포 웹', folder: '로컬 폴더', url: '개발 서버 주소' },
        folderHint: '/Users/me/dou-app/dist/apps/web',
        urlHint: 'http://localhost:4200',
        apply: '적용하고 다시 시작',
        restartNote: '소스를 바꾸면 셸이 다시 시작해요. 시작할 때 출처와 권한이 정해지기 때문이에요.',
        confirm: '셸을 다시 시작할까요?',
        restart: '다시 시작',
        cancel: '취소',
        restarting: '다시 시작해요…',
        unknown: '알 수 없음',
    },
    en: {
        title: 'Environment',
        lead: 'Choose which web runs against which server.',
        stage: 'Stage',
        stageNote: stage =>
            `This build talks to the ${stage} servers. The stage comes from the build or DOU_STAGE and is not changed here.`,
        source: 'Source',
        now: 'Now',
        kinds: { default: 'Deployed web', folder: 'Local folder', url: 'Dev server URL' },
        folderHint: '/Users/me/dou-app/dist/apps/web',
        urlHint: 'http://localhost:4200',
        apply: 'Apply and restart',
        restartNote:
            'Changing the source restarts the shell, because the origin and its permissions are fixed at start.',
        confirm: 'Restart the shell?',
        restart: 'Restart',
        cancel: 'Cancel',
        restarting: 'Restarting…',
        unknown: 'unknown',
    },
};

let draftKind = null;
let draftText = '';

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const layout = await k.invoke('studio_layout').catch(() => ({}));
    const source = view.source || {};
    const kind = draftKind ?? source.kind ?? 'default';
    const stage = layout.build || T.unknown;

    const input = el('input', {
        type: 'text',
        class: 'filter-input wide',
        spellcheck: 'false',
        placeholder: kind === 'folder' ? T.folderHint : T.urlHint,
        value: draftKind ? draftText : kind === source.kind ? source.source || '' : '',
        oninput: () => {
            draftKind = kind;
            draftText = input.value;
        },
    });

    const apply = async () => {
        const wanted = kind === 'default' ? 'default' : input.value.trim();
        if (!wanted) return;
        const yes = await window.douConfirm?.ask({
            title: T.confirm,
            body: T.restartNote,
            confirm: T.restart,
            cancel: T.cancel,
            danger: false,
        });
        if (!yes) return;
        k.set('env.source', wanted)
            .then(() => {
                draftKind = null;
                context.notice(T.restarting);
            })
            .catch(() => null);
    };

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.stage),
        el(
            'div',
            { class: 'card' },
            k.line(stage, T.stageNote(stage), el('span', { class: 'build-badge', 'data-build': stage }, stage))
        ),
        el('h2', {}, T.source),
        el(
            'div',
            { class: 'card' },
            k.line(T.now, source.url || T.unknown, el('span', { class: 'tag on' }, T.kinds[source.kind] || T.unknown))
        ),
        k.seg(T.source, Object.entries(T.kinds), kind, value => {
            draftKind = value;
            draftText = '';
            render(container, context);
        }),
        ...(kind === 'default' ? [] : [input]),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'action primary', onclick: apply }, T.apply)),
        el('p', { class: 'note muted' }, T.restartNote)
    );
};
