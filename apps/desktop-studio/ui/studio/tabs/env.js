import { kit } from './kit.js';

const PROD_WEB = 'https://dou.chatic.io';
const DEV_WEB = 'https://dou-dev.chatic.io';

const TEXT = {
    ko: {
        title: '환경',
        lead: '이 프로필이 어떤 웹을 어느 서버로 띄울지 정한다.',
        stage: 'Stage',
        stageNote: (stage, build) =>
            stage === build
                ? `이 프로필의 엔진은 ${stage} 서버를 쓴다. Stage는 프로필 폴더의 stage 파일로 정하며 여기서는 바꾸지 않는다.`
                : `이 프로필의 엔진은 ${stage} 서버를 쓴다. 이 Studio는 ${build} 빌드라서 소셜 로그인과 푸시는 ${build} 프로필만 받는다. 전화번호로 로그인한다.`,
        source: '소스',
        now: '지금',
        kinds: { prod: '배포 prod 웹', dev: '배포 dev 웹', url: '로컬 주소', folder: '로컬 폴더' },
        stageDefault: '이 stage 기본',
        folderHint: '/Users/me/dou-app/dist/apps/web',
        urlHint: 'http://localhost:5003',
        apply: '적용',
        applyNote: '이 프로필의 페이지만 새 소스로 다시 연다. 다른 패널과 엔진은 그대로다.',
        loopbackNote: 'localhost 소스는 이번 실행 동안만 쓴다. 다음 시작에는 기본 웹으로 돌아간다.',
        crossNote: (web, stage) =>
            `${web} 웹은 자기 stage로 동작하지만 이 프로필의 엔진은 ${stage} 서버를 쓴다. 섞인 조합은 화면 확인용으로만 쓴다.`,
        applied: '이 프로필의 페이지를 새 소스로 열었다.',
        unknown: '알 수 없음',
    },
    en: {
        title: 'Environment',
        lead: 'Choose which web this profile runs against which server.',
        stage: 'Stage',
        stageNote: (stage, build) =>
            stage === build
                ? `This profile's engine talks to the ${stage} servers. The stage comes from the profile folder's stage file and is not changed here.`
                : `This profile's engine talks to the ${stage} servers. This Studio is a ${build} build, so social sign-in and push reach ${build} profiles only: sign in with a phone number.`,
        source: 'Source',
        now: 'Now',
        kinds: { prod: 'Deployed prod web', dev: 'Deployed dev web', url: 'Local address', folder: 'Local folder' },
        stageDefault: 'stage default',
        folderHint: '/Users/me/dou-app/dist/apps/web',
        urlHint: 'http://localhost:5003',
        apply: 'Apply',
        applyNote: "Only this profile's page opens again on the new source. Other panes and engines stay as they are.",
        loopbackNote: 'A localhost source is used for this run only. The next start loads the default web.',
        crossNote: (web, stage) =>
            `The ${web} web keeps its own stage while this profile's engine talks to the ${stage} servers. Use the mix only to look at screens.`,
        applied: "This profile's page opened on the new source.",
        unknown: 'unknown',
    },
};

const originOf = url => {
    try {
        return new URL(url).origin;
    } catch {
        return null;
    }
};

export const kindOf = source => {
    if (source.kind === 'folder') return 'folder';
    const origin = originOf(source.url || '');
    if (origin === PROD_WEB) return 'prod';
    if (origin === DEV_WEB) return 'dev';
    return source.url ? 'url' : null;
};

const isLoopback = url => {
    try {
        return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
    } catch {
        return false;
    }
};

export const sourceNotes = (context, kind, stage, url = '') => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    return [
        ...((kind === 'prod' || kind === 'dev') && kind !== stage
            ? [el('p', { class: 'note warn' }, T.crossNote(kind, stage))]
            : []),
        ...(kind === 'url' || isLoopback(url) ? [el('p', { class: 'note muted' }, T.loopbackNote)] : []),
    ];
};

let draftKind = null;
let draftText = '';

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const source = view.source || {};
    const stage = source.stage || T.unknown;
    const build = source.build || stage;
    const current = kindOf(source);
    const kind = draftKind ?? current ?? 'prod';
    const kinds = Object.entries(T.kinds).filter(([value]) => value !== 'folder' || source.folderAllowed === true);
    const labelled = kinds.map(([value, label]) =>
        originOf(source.defaultUrl || '') === (value === 'prod' ? PROD_WEB : value === 'dev' ? DEV_WEB : null)
            ? [value, `${label} · ${T.stageDefault}`]
            : [value, label]
    );
    const typed = kind === 'url' || kind === 'folder';

    const input = el('input', {
        type: 'text',
        class: 'filter-input wide',
        spellcheck: 'false',
        placeholder: kind === 'folder' ? T.folderHint : T.urlHint,
        value: draftKind ? draftText : kind === current ? source.source || '' : '',
        oninput: () => {
            draftKind = kind;
            draftText = input.value;
        },
    });

    const apply = () => {
        const wanted = typed ? input.value.trim() : kind;
        if (!wanted) return;
        k.set('env.source', wanted)
            .then(() => {
                draftKind = null;
                draftText = '';
                context.notice(T.applied);
                render(container, context);
            })
            .catch(() => null);
    };

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.stage),
        el(
            'div',
            { class: 'card' },
            k.line(stage, T.stageNote(stage, build), el('span', { class: 'build-badge', 'data-build': stage }, stage))
        ),
        el('h2', {}, T.source),
        el(
            'div',
            { class: 'card' },
            k.line(
                T.now,
                source.url || T.unknown,
                el('span', { class: 'tag on' }, current ? T.kinds[current] : T.unknown)
            )
        ),
        k.seg(T.source, labelled, kind, value => {
            draftKind = value;
            draftText = '';
            render(container, context);
        }),
        ...(typed ? [input] : []),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'action primary', onclick: apply }, T.apply)),
        el('p', { class: 'note muted' }, T.applyNote),
        ...sourceNotes(context, kind, stage, source.url || '')
    );
};
