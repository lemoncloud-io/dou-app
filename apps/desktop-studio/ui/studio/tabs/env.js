import { kit } from './kit.js';

const PROD_WEB = 'https://dou.chatic.io';
const DEV_WEB = 'https://dou-dev.chatic.io';

const TEXT = {
    ko: {
        title: '환경',
        lead: '이 프로필이 어느 스테이지에서 어떤 웹을 띄울지 정한다.',
        stage: '스테이지',
        stageNote: (stage, build) =>
            (stage === build
                ? `웹과 엔진이 모두 ${stage} 서버를 쓴다.`
                : `웹과 엔진이 모두 ${stage} 서버를 쓴다. 이 Studio는 ${build} 빌드라서 소셜 로그인과 푸시는 ${build} 프로필만 받는다. 전화번호로 로그인한다.`) +
            ' 바꾸면 이 창이 그 스테이지의 프로필로 바뀐다. 계정은 프로필마다 따로다.',
        stageSwitched: stage => `${stage} 프로필로 바꿨다. 처음 여는 프로필이면 로그인한다.`,
        web: '웹',
        webKinds: { deployed: '배포된 사이트', local: '로컬' },
        webNote: {
            deployed: url => `${url}을 띄운다.`,
            local: '이 컴퓨터에서 띄운 웹 개발 서버를 쓴다. 개발 서버를 먼저 띄워 둔다.',
        },
        otherSource: '고급 설정에서 고른 소스를 쓰고 있다.',
        advanced: '고급 설정',
        source: '다른 소스',
        sourceLead: '다른 스테이지의 배포 웹이나 임의의 주소를 이 프로필 엔진에 붙인다. 화면 확인용이다.',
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
        engine: '엔진',
        envFile: 'env 파일',
        server: '서버 주소',
        origins: { build: '빌드 기본값', file: 'env 파일' },
        originNote: {
            build: '이 Studio 빌드에 구운 이 stage의 주소를 쓴다.',
            file: '이 프로필 폴더의 dou.env를 쓴다. 값은 여기 보이지 않는다.',
        },
        engineStatus: {
            off: '없음',
            starting: '켜는 중',
            running: '실행 중',
            attached: '다른 dou가 실행 중',
            stopped: '정지',
            failed: '멈춤',
        },
        noServer: stage =>
            `이 빌드에는 ${stage} 서버 주소가 없어 엔진이 멈췄다. 고급 설정에서 env 파일을 지정하면 이 프로필의 엔진만 다시 뜬다.`,
        pick: 'env 파일 지정',
        clear: '지우기',
        pickTitle: '이 프로필의 env 파일',
        pickNote:
            'VITE_로 시작하는 키만 받는다. 파일은 이 프로필 폴더의 dou.env로 복사되고 이 프로필의 엔진만 다시 뜬다.',
        fileSet: count => `env 파일을 지정했다(키 ${count}개). 이 프로필의 엔진을 다시 띄운다.`,
        fileCleared: 'env 파일을 지웠다. 이 프로필의 엔진을 다시 띄운다.',
        attachedNote: '다른 dou가 이 프로필을 쓰고 있다. 그 dou를 멈춰야 새 설정이 쓰인다.',
    },
    en: {
        title: 'Environment',
        lead: 'Choose the stage this profile runs on and which web it shows.',
        stage: 'Stage',
        stageNote: (stage, build) =>
            (stage === build
                ? `The web and the engine both talk to the ${stage} servers.`
                : `The web and the engine both talk to the ${stage} servers. This Studio is a ${build} build, so social sign-in and push reach ${build} profiles only: sign in with a phone number.`) +
            ' Switching opens a profile of that stage in this window. Each profile has its own account.',
        stageSwitched: stage => `Switched to the ${stage} profile. Sign in if it is new.`,
        web: 'Web',
        webKinds: { deployed: 'Deployed site', local: 'Local' },
        webNote: {
            deployed: url => `Shows ${url}.`,
            local: 'Uses a web dev server running on this computer. Start the dev server first.',
        },
        otherSource: 'Using a source chosen under Advanced.',
        advanced: 'Advanced',
        source: 'Other source',
        sourceLead: "Puts another stage's deployed web or any address on this profile's engine, to look at screens.",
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
        unknown: 'Unknown',
        engine: 'Engine',
        envFile: 'Env file',
        server: 'Server address',
        origins: { build: 'Build default', file: 'Env file' },
        originNote: {
            build: "Uses the address this Studio build carries for the profile's stage.",
            file: "Uses dou.env in this profile's folder. Its values are not shown here.",
        },
        engineStatus: {
            off: 'None',
            starting: 'Starting',
            running: 'Running',
            attached: 'Another dou runs it',
            stopped: 'Stopped',
            failed: 'Stopped',
        },
        noServer: stage =>
            `This build has no ${stage} server address, so the engine stopped. Choose an env file under Advanced and only this profile's engine starts again.`,
        pick: 'Choose env file',
        clear: 'Clear',
        pickTitle: "This profile's env file",
        pickNote:
            "Only keys starting with VITE_ are taken. The file is copied to dou.env in this profile's folder and only this profile's engine starts again.",
        fileSet: count => `Env file set (${count} keys). This profile's engine starts again.`,
        fileCleared: "Env file cleared. This profile's engine starts again.",
        attachedNote: 'Another dou serves this profile. Stop it for the new setting to be used.',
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

export const engineNote = (T, engine, stage) => {
    if (!engine) return null;
    if (engine.reason === 'no_server') return T.noServer(stage);
    if (engine.status === 'failed') return engine.message || null;
    return null;
};

const pickFile = title =>
    window.__TAURI_INTERNALS__.invoke('plugin:dialog|open', {
        options: { title, multiple: false, directory: false },
    });

let draftKind = null;
let draftText = '';
let draftLocal = null;
let advancedOpen = false;

const deployedOf = stage => (stage === 'prod' ? PROD_WEB : stage === 'dev' ? DEV_WEB : null);

export const webKindOf = (source, stage) => {
    const url = source.url || '';
    if (source.kind !== 'folder' && isLoopback(url)) return 'local';
    if (kindOf(source) === stage) return 'deployed';
    return null;
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const source = view.source || {};
    const stage = source.stage || T.unknown;
    const build = source.build || stage;
    const current = kindOf(source);
    const rerender = () => render(container, context);

    const setSource = wanted =>
        k
            .set('env.source', wanted)
            .then(() => {
                draftKind = null;
                draftText = '';
                draftLocal = null;
                context.notice(T.applied);
                rerender();
            })
            .catch(() => null);

    const switchStage = wanted =>
        k
            .set('env.stage', wanted)
            .then(result => {
                if (result?.switched) context.notice(T.stageSwitched(wanted));
                rerender();
            })
            .catch(() => null);

    const webKind = webKindOf(source, stage);
    const shownWeb = draftLocal !== null ? 'local' : webKind;
    const localInput = el('input', {
        type: 'text',
        class: 'filter-input wide',
        spellcheck: 'false',
        placeholder: T.urlHint,
        value: draftLocal ?? (webKind === 'local' ? source.url || '' : ''),
        oninput: () => {
            draftLocal = localInput.value;
        },
    });
    const applyLocal = () => {
        const wanted = localInput.value.trim() || T.urlHint;
        setSource(wanted);
    };
    const webSection = [
        el('h2', {}, T.web),
        el(
            'div',
            { class: 'card' },
            k.line(
                T.now,
                source.url || T.unknown,
                el('span', { class: 'tag on' }, webKind ? T.webKinds[webKind] : current ? T.kinds[current] : T.unknown)
            )
        ),
        k.seg(T.web, Object.entries(T.webKinds), shownWeb, value => {
            if (value === 'deployed') {
                setSource(stage);
                return;
            }
            draftLocal = '';
            rerender();
        }),
        ...(shownWeb === 'local'
            ? [
                  localInput,
                  el(
                      'div',
                      { class: 'row' },
                      el('button', { type: 'button', class: 'action primary', onclick: applyLocal }, T.apply)
                  ),
                  el('p', { class: 'note muted' }, T.webNote.local),
                  el('p', { class: 'note muted' }, T.loopbackNote),
              ]
            : shownWeb === 'deployed'
              ? [el('p', { class: 'note muted' }, T.webNote.deployed(deployedOf(stage) || source.url || stage))]
              : [el('p', { class: 'note warn' }, T.otherSource)]),
    ];

    const envFile = view.envFile || {};
    const engine = view.engine || {};
    const origin = envFile.origin === 'file' ? 'file' : 'build';
    const changed = (result, message) => {
        context.notice(result?.engine === 'attached' ? T.attachedNote : message);
        rerender();
    };
    const choose = () =>
        pickFile(T.pickTitle)
            .then(path => {
                if (typeof path !== 'string' || !path) return null;
                return k
                    .set('env.file', { path })
                    .then(result => changed(result, T.fileSet(result?.keys?.length ?? 0)));
            })
            .catch(() => null);
    const clear = () =>
        k
            .set('env.file', null)
            .then(result => changed(result, T.fileCleared))
            .catch(() => null);
    const note = engineNote(T, engine, stage);
    if (engine.reason === 'no_server') advancedOpen = true;

    const kind = draftKind ?? current ?? 'prod';
    const kinds = Object.entries(T.kinds).filter(([value]) => value !== 'folder' || source.folderAllowed === true);
    const labelled = kinds.map(([value, label]) =>
        originOf(source.defaultUrl || '') === deployedOf(value)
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
        if (wanted) setSource(wanted);
    };

    const advanced = el(
        'details',
        {
            class: 'more',
            open: advancedOpen,
            ontoggle: event => {
                advancedOpen = event.currentTarget.open;
            },
        },
        el('summary', {}, T.advanced),
        el('h2', {}, T.envFile),
        el(
            'div',
            { class: 'card' },
            k.line(T.server, T.originNote[origin], el('span', { class: 'tag on' }, T.origins[origin]))
        ),
        el(
            'div',
            { class: 'row' },
            el('button', { type: 'button', class: 'action primary', onclick: choose }, T.pick),
            envFile.present ? el('button', { type: 'button', class: 'action', onclick: clear }, T.clear) : null
        ),
        el('p', { class: 'note muted' }, T.pickNote),
        el('h2', {}, T.source),
        el('p', { class: 'note muted' }, T.sourceLead),
        k.seg(T.source, labelled, kind, value => {
            draftKind = value;
            draftText = '';
            rerender();
        }),
        ...(typed ? [input] : []),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'action primary', onclick: apply }, T.apply)),
        el('p', { class: 'note muted' }, T.applyNote),
        ...sourceNotes(context, kind, stage, source.url || '')
    );

    container.replaceChildren(
        ...k.head(T.title, T.lead),
        el('h2', {}, T.stage),
        k.seg(
            T.stage,
            [
                ['prod', 'prod'],
                ['dev', 'dev'],
            ],
            stage,
            switchStage
        ),
        el('p', { class: 'note muted' }, T.stageNote(stage, build)),
        el(
            'div',
            { class: 'card' },
            k.line(
                T.engine,
                note,
                el(
                    'span',
                    { class: 'badge' + (engine.status === 'failed' ? ' warn' : '') },
                    T.engineStatus[engine.status] || T.unknown
                )
            )
        ),
        ...webSection,
        advanced
    );
};
