import { kit } from './kit.js';

const PROD_WEB = 'https://dou.chatic.io';
const DEV_WEB = 'https://dou-dev.chatic.io';
export const LOCAL_WEB = 'http://localhost:5023';
export const SERVERS = ['prod', 'dev', 'local'];

const TEXT = {
    ko: {
        title: '환경',
        lead: '이 프로필이 어떤 서버에 접속하고 어떤 화면을 띄울지 골라요. 지금 보고 있는 프로필에만 적용되고, 다른 프로필은 그대로예요.',
        server: '서버',
        serverLead: '메시지를 주고받는 곳',
        servers: {
            prod: ['운영 서버', '실제 사용자가 쓰는 곳'],
            dev: ['개발 서버', '팀이 시험하는 곳'],
            local: ['로컬 서버', '내 컴퓨터에서 돌아가요'],
        },
        names: { prod: '운영', dev: '개발', local: '로컬' },
        serverNote: (stage, build) =>
            (stage === build
                ? ''
                : `이 Studio는 ${build} 빌드라서 소셜 로그인과 푸시는 ${build} 프로필에서만 돼요. 전화번호로 로그인해요. `) +
            '운영 · 개발 서버를 바꾸면 그 서버의 프로필로 옮겨 가요. 계정은 프로필마다 따로예요.',
        localNote:
            '로컬 서버는 이 프로필의 백그라운드만 내 컴퓨터의 로컬 서버로 돌려요. 로컬 서버는 전용 프로필을 따로 쓰는 걸 추천해요.',
        stageSwitched: name => `${name} 서버 프로필로 옮겼어요. 처음 여는 프로필이면 로그인해요.`,
        serverSet: name => `백그라운드를 ${name} 서버로 바꿨어요. 백그라운드가 다시 켜져요.`,
        replaceTitle: '서버 주소 설정을 로컬 서버용으로 바꿀까요?',
        replaceText:
            '이 프로필에는 고급 설정에서 고른 서버 주소 설정(env 파일)이 있어요. 로컬 서버를 쓰는 동안 잠시 치워 두고, 다른 서버로 돌아가면 되돌려요.',
        replace: '바꾸기',
        cancel: '취소',
        web: '화면',
        webLead: 'Studio에 띄울 웹',
        webs: {
            prod: ['운영 웹', 'dou.chatic.io'],
            dev: ['개발 웹', 'dou-dev.chatic.io'],
            local: ['로컬 웹', '내 컴퓨터에서 띄운 웹'],
        },
        other: '다른 주소',
        localKinds: { url: '개발 서버 주소', folder: '빌드한 폴더' },
        urlLabel: '로컬 웹 주소',
        folderLabel: '빌드한 폴더 경로',
        urlHint: LOCAL_WEB,
        folderHint: '/Users/me/dou-app/dist/apps/web',
        open: '열기',
        urlHelp:
            '코드를 고치면 바로 반영돼요. 로컬 서버 주소로 만든 웹이어야 해요. Studio는 웹이 어느 서버로 만들어졌는지 읽지 못해요.',
        folderHelp: '한 번 빌드한 결과를 그대로 띄워요. 개발 빌드의 Studio에서만 쓸 수 있어요.',
        loopbackNote: '로컬 웹은 이번 실행 동안만 써요. Studio를 다시 켜면 기본 웹으로 돌아가요.',
        applied: '이 프로필의 화면을 새 웹으로 열었어요.',
        same: name => `화면과 백그라운드가 같은 ${name} 서버를 봐요`,
        sameText: '화면에 보이는 대화와 에이전트가 읽는 대화가 같아요.',
        differ: (screen, engine) => `화면은 ${screen} 서버, 백그라운드는 ${engine} 서버를 봐요`,
        differText:
            '웹은 만들 때 정해진 서버에만 접속해요. 이대로면 화면에 보이는 대화와 에이전트가 읽는 대화가 달라요. 화면 모양만 볼 때만 쓰세요.',
        unknownScreen: '화면이 어느 서버를 보는지 알 수 없어요',
        unknownText: '고급 설정에서 고른 다른 주소를 띄우고 있어요.',
        align: name => `화면도 ${name} 웹으로 맞추기`,
        prep: '로컬 서버 준비하기',
        prepCount: done => `3단계 중 ${done}단계 끝`,
        docker: 'Docker 켜기',
        dockerText: 'Docker Desktop을 켜 둬요. 로컬 서버를 돌리는 프로그램이에요.',
        harness: '로컬 서버 켜기',
        on: '켜졌어요',
        off: '꺼져 있어요',
        onText: routes => (routes == null ? '입구가 답해요.' : `입구가 답해요. 연결된 서비스 경로 ${routes}개.`),
        offText:
            '터미널에서 아래 명령으로 켜요. 처음에 넣어 둘 데이터(대화방 · 대화 · 초대)까지 함께 넣어요. 처음엔 몇 분 걸려요.',
        reposHint: '<서비스 저장소들이 있는 폴더>',
        copy: '명령 복사',
        copied: '명령을 복사했어요.',
        check: '다시 확인',
        login: '테스트 계정으로 로그인',
        loginText:
            '미리 넣어 둔 테스트 계정(이메일)으로 들어가요. 계정은 마지막 명령(status)이 알려 줘요. 로컬 서버에서는 Google 로그인이 안 돼요.',
        engine: '백그라운드',
        engineStatus: {
            off: '없음',
            starting: '켜는 중',
            running: '실행 중',
            attached: '다른 dou가 실행 중',
            stopped: '정지',
            failed: '멈춤',
        },
        noServer: stage =>
            `이 빌드에는 ${stage} 서버 주소가 없어 백그라운드가 멈췄어요. 고급 설정에서 서버 주소 설정을 고르면 이 프로필의 백그라운드만 다시 켜져요.`,
        unknown: '알 수 없음',
        advanced: '고급 설정',
        envFile: '서버 주소 설정 (env 파일)',
        origins: { build: '빌드 기본값', file: 'env 파일', local: '로컬 서버' },
        originNote: {
            build: '이 Studio 빌드에 들어 있는 주소를 써요.',
            file: '이 프로필 폴더의 dou.env를 써요. 값은 여기 보이지 않아요.',
            local: 'Studio가 넣은 로컬 서버 주소를 써요. 다른 서버를 고르면 지워져요.',
        },
        pick: 'env 파일 고르기',
        clear: '지우기',
        pickTitle: '이 프로필의 env 파일',
        pickNote:
            'VITE_로 시작하는 키만 받아요. 파일은 이 프로필 폴더의 dou.env로 복사되고, 이 프로필의 백그라운드만 다시 켜져요.',
        fileSet: count => `env 파일을 골랐어요(키 ${count}개). 이 프로필의 백그라운드가 다시 켜져요.`,
        fileCleared: 'env 파일을 지웠어요. 이 프로필의 백그라운드가 다시 켜져요.',
        attachedNote: '다른 dou가 이 프로필을 쓰고 있어요. 그 dou를 멈춰야 새 설정이 쓰여요.',
        source: '다른 웹',
        sourceLead: '다른 서버의 웹이나 아무 주소를 이 프로필에 띄워요. 화면 확인용이에요.',
        now: '지금',
        kinds: { prod: '운영 웹', dev: '개발 웹', url: '로컬 주소', folder: '빌드한 폴더' },
        stageDefault: '이 프로필 기본',
        apply: '적용',
        applyNote: '이 프로필의 화면만 새 웹으로 다시 열어요. 다른 패널과 백그라운드는 그대로예요.',
        crossNote: (web, stage) =>
            `${web} 웹은 자기 서버에 접속하지만 이 프로필의 백그라운드는 ${stage} 서버를 봐요. 섞인 조합은 화면 확인용으로만 써요.`,
    },
    en: {
        title: 'Environment',
        lead: 'Choose the server this profile connects to and the web it shows. Only the profile you are looking at changes; other profiles stay as they are.',
        server: 'Server',
        serverLead: 'Where messages go',
        servers: {
            prod: ['Production server', 'Where real users are'],
            dev: ['Development server', 'Where the team tests'],
            local: ['Local server', 'Runs on this computer'],
        },
        names: { prod: 'production', dev: 'development', local: 'local' },
        serverNote: (stage, build) =>
            (stage === build
                ? ''
                : `This Studio is a ${build} build, so social sign-in and push reach ${build} profiles only: sign in with a phone number. `) +
            'Picking the production or development server moves to a profile of that server. Each profile has its own account.',
        localNote:
            "The local server moves only this profile's background to the local server on this computer. A profile of its own for the local server is best.",
        stageSwitched: name => `Moved to a ${name} server profile. Sign in if it is new.`,
        serverSet: name => `The background now uses the ${name} server and starts again.`,
        replaceTitle: 'Use the local server addresses instead of the server settings?',
        replaceText:
            'This profile has server settings (an env file) chosen under Advanced. They are set aside while the local server is used and come back when you pick another server.',
        replace: 'Replace',
        cancel: 'Cancel',
        web: 'Screen',
        webLead: 'The web shown in Studio',
        webs: {
            prod: ['Production web', 'dou.chatic.io'],
            dev: ['Development web', 'dou-dev.chatic.io'],
            local: ['Local web', 'A web served on this computer'],
        },
        other: 'Other address',
        localKinds: { url: 'Dev server address', folder: 'Built folder' },
        urlLabel: 'Local web address',
        folderLabel: 'Built folder path',
        urlHint: LOCAL_WEB,
        folderHint: '/Users/me/dou-app/dist/apps/web',
        open: 'Open',
        urlHelp:
            'Code changes show at once. The web must be built for the local server; Studio cannot read which server a web was built for.',
        folderHelp: 'Shows a build as it is. Only a development build of Studio can use it.',
        loopbackNote: 'A local web is used for this run only. The next start shows the default web.',
        applied: "This profile's screen opened on the new web.",
        same: name => `The screen and the background use the same ${name} server`,
        sameText: 'The chats on screen are the chats the agent reads.',
        differ: (screen, engine) => `The screen uses the ${screen} server, the background the ${engine} server`,
        differText:
            'A web talks only to the server it was built for. As it is, the chats on screen differ from the chats the agent reads. Use it only to look at screens.',
        unknownScreen: 'Which server the screen uses is unknown',
        unknownText: 'Another address chosen under Advanced is shown.',
        align: name => `Show the ${name} web too`,
        prep: 'Get the local server ready',
        prepCount: done => `${done} of 3 done`,
        docker: 'Start Docker',
        dockerText: 'Keep Docker Desktop running. It runs the local server.',
        harness: 'Start the local server',
        on: 'Running',
        off: 'Off',
        onText: routes => (routes == null ? 'The entry answers.' : `The entry answers with ${routes} service routes.`),
        offText:
            'Start it in a terminal with the commands below. It also puts in the data to start with (rooms, chats, invites). The first start takes a few minutes.',
        reposHint: '<folder with the service repositories>',
        copy: 'Copy commands',
        copied: 'Commands copied.',
        check: 'Check again',
        login: 'Sign in with a test account',
        loginText:
            'Sign in with the test account (email) that is put in. The last command (status) names it. Google sign-in does not work on the local server.',
        engine: 'Background',
        engineStatus: {
            off: 'None',
            starting: 'Starting',
            running: 'Running',
            attached: 'Another dou runs it',
            stopped: 'Stopped',
            failed: 'Stopped',
        },
        noServer: stage =>
            `This build has no ${stage} server address, so the background stopped. Choose server settings under Advanced and only this profile's background starts again.`,
        unknown: 'Unknown',
        advanced: 'Advanced',
        envFile: 'Server settings (env file)',
        origins: { build: 'Build default', file: 'Env file', local: 'Local server' },
        originNote: {
            build: 'Uses the addresses this Studio build carries.',
            file: "Uses dou.env in this profile's folder. Its values are not shown here.",
            local: 'Uses the local server addresses Studio put in. Picking another server removes them.',
        },
        pick: 'Choose env file',
        clear: 'Clear',
        pickTitle: "This profile's env file",
        pickNote:
            "Only keys starting with VITE_ are taken. The file is copied to dou.env in this profile's folder and only this profile's background starts again.",
        fileSet: count => `Env file set (${count} keys). This profile's background starts again.`,
        fileCleared: "Env file cleared. This profile's background starts again.",
        attachedNote: 'Another dou serves this profile. Stop it for the new setting to be used.',
        source: 'Other web',
        sourceLead: "Shows another server's web or any address on this profile, to look at screens.",
        now: 'Now',
        kinds: { prod: 'Production web', dev: 'Development web', url: 'Local address', folder: 'Built folder' },
        stageDefault: 'profile default',
        apply: 'Apply',
        applyNote:
            "Only this profile's screen opens again on the new web. Other panes and the background stay as they are.",
        crossNote: (web, stage) =>
            `The ${web} web talks to its own server while this profile's background uses the ${stage} server. Use the mix only to look at screens.`,
    },
};

export const harnessCommands = reposHint =>
    [
        `export HARNESS_REPOS=${reposHint}`,
        'node bin/harness.ts up declarations/declaration.yml --patches declarations/patches.yml --sets invite-waiting',
        'node bin/harness.ts status',
    ].join('\n');

const originOf = url => {
    try {
        return new URL(url).origin;
    } catch {
        return null;
    }
};

const isLoopback = url => {
    try {
        return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
    } catch {
        return false;
    }
};

export const kindOf = source => {
    if (source.kind === 'folder') return 'folder';
    const origin = originOf(source.url || '');
    if (origin === PROD_WEB) return 'prod';
    if (origin === DEV_WEB) return 'dev';
    return source.url ? 'url' : null;
};

export const screenOf = source => {
    const kind = kindOf(source || {});
    if (kind === 'prod' || kind === 'dev') return kind;
    if (kind === 'folder' || isLoopback(source?.url || '')) return 'local';
    return null;
};

export const webFor = (server, localWeb) => (server === 'local' ? localWeb || LOCAL_WEB : server);

export const serverRequest = (wanted, { personFile = false, confirmed = false, web } = {}) => {
    if (wanted !== 'local') return { value: wanted };
    if (personFile && !confirmed) return { confirm: true };
    return { value: { server: 'local', replace: Boolean(personFile && confirmed), web: web || LOCAL_WEB } };
};

export const matchOf = server => {
    const engine = server?.selected ?? null;
    const screen = server?.screen ?? null;
    if (!engine) return { state: 'unknown', engine, screen, align: null };
    if (!screen) return { state: 'unknown', engine, screen, align: engine };
    if (server.mismatch || screen !== engine) return { state: 'mismatch', engine, screen, align: engine };
    return { state: 'same', engine, screen, align: null };
};

export const setupOf = server => {
    if (server?.selected !== 'local') return null;
    const on = server.local?.status === 'on';
    return {
        on,
        routes: server.local?.routes ?? null,
        done: on ? 2 : 0,
        steps: [
            { id: 'docker', state: on ? 'done' : 'todo' },
            { id: 'harness', state: on ? 'done' : 'now' },
            { id: 'login', state: on ? 'now' : 'todo' },
        ],
    };
};

export const sourceNotes = (context, kind, stage, url = '') => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    return [
        ...((kind === 'prod' || kind === 'dev') && kind !== stage
            ? [el('p', { class: 'note warn' }, T.crossNote(T.names[kind], T.names[stage] || stage))]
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
let localKind = null;
let localWeb = LOCAL_WEB;
let confirming = false;
let advancedOpen = false;
let stopPoll = null;
let shownProfile = null;

const forgetDrafts = () => {
    draftKind = null;
    draftText = '';
    draftLocal = null;
    localKind = null;
    localWeb = LOCAL_WEB;
    confirming = false;
};

const deployedOf = stage => (stage === 'prod' ? PROD_WEB : stage === 'dev' ? DEV_WEB : null);

const choices = (k, label, options, chosen, onPick) =>
    k.el(
        'div',
        { class: 'pick-cards', role: 'radiogroup', 'aria-label': label },
        options.map(([value, [name, sub]]) =>
            k.el(
                'button',
                {
                    type: 'button',
                    role: 'radio',
                    class: 'pick-card',
                    'aria-checked': String(value === chosen),
                    onclick: () => value !== chosen && onPick(value),
                },
                k.el('span', { class: 'pick-card-name' }, name),
                k.el('span', { class: 'pick-card-sub' }, sub)
            )
        )
    );

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const view = await k.get();
    const source = view.source || {};
    const server = view.server || {};
    const stage = source.stage || T.unknown;
    const build = source.build || stage;
    const current = kindOf(source);
    const rerender = () => render(container, context);
    const localKindNow = () =>
        source.folderAllowed === true ? (localKind ?? (source.kind === 'folder' ? 'folder' : 'url')) : 'url';
    stopPoll?.();
    stopPoll = null;
    const profile = context.profile?.() ?? '';
    if (profile !== shownProfile) {
        forgetDrafts();
        shownProfile = profile;
    }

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

    const pickServer = (wanted, confirmed = false) => {
        const typedWeb = localKindNow() === 'url' ? draftLocal?.trim() : '';
        const request = serverRequest(wanted, {
            personFile: server.personFile === true,
            confirmed,
            web: typedWeb || localWeb,
        });
        if (request.confirm) {
            confirming = true;
            rerender();
            return;
        }
        confirming = false;
        k.set('env.server', request.value)
            .then(result => {
                if (result?.switched?.switched) context.notice(T.stageSwitched(T.names[wanted]));
                else context.notice(result?.engine === 'attached' ? T.attachedNote : T.serverSet(T.names[wanted]));
                rerender();
            })
            .catch(() => null);
    };

    const selected = server.selected || stage;
    const serverSection = [
        el('h2', {}, `${T.server} `, el('span', { class: 'h2-lead' }, `· ${T.serverLead}`)),
        choices(
            k,
            T.server,
            SERVERS.map(id => [id, T.servers[id]]),
            confirming ? 'local' : selected,
            value => pickServer(value)
        ),
        ...(confirming
            ? [
                  el(
                      'div',
                      { class: 'banner warn', role: 'alertdialog', 'aria-label': T.replaceTitle },
                      el('strong', {}, T.replaceTitle),
                      el('p', {}, T.replaceText),
                      el(
                          'div',
                          { class: 'row' },
                          el(
                              'button',
                              { type: 'button', class: 'action primary', onclick: () => pickServer('local', true) },
                              T.replace
                          ),
                          el(
                              'button',
                              {
                                  type: 'button',
                                  class: 'action',
                                  onclick: () => {
                                      confirming = false;
                                      rerender();
                                  },
                              },
                              T.cancel
                          )
                      )
                  ),
              ]
            : []),
        el('p', { class: 'note muted' }, selected === 'local' ? T.localNote : T.serverNote(stage, build)),
    ];

    const screen = server.screen ?? screenOf(source);
    const shownWeb = draftLocal !== null ? 'local' : screen;
    const folderAllowed = source.folderAllowed === true;
    const kindShown = localKindNow();
    if (screen === 'local' && draftLocal === null && source.kind !== 'folder' && source.url) {
        localWeb = originOf(source.url) || localWeb;
    }
    const localInput = el('input', {
        type: 'text',
        class: 'filter-input wide',
        spellcheck: 'false',
        'aria-label': kindShown === 'folder' ? T.folderLabel : T.urlLabel,
        placeholder: kindShown === 'folder' ? T.folderHint : T.urlHint,
        value:
            draftLocal ?? (kindShown === 'folder' ? (source.kind === 'folder' ? source.source || '' : '') : localWeb),
        oninput: () => {
            draftLocal = localInput.value;
        },
    });
    const openLocal = () => {
        const typed = localInput.value.trim();
        if (kindShown === 'folder') {
            if (typed) setSource(typed);
            return;
        }
        localWeb = typed || LOCAL_WEB;
        setSource(localWeb);
    };
    const webSection = [
        el('h2', {}, `${T.web} `, el('span', { class: 'h2-lead' }, `· ${T.webLead}`)),
        choices(
            k,
            T.web,
            SERVERS.map(id => [id, T.webs[id]]),
            shownWeb,
            value => {
                if (value === 'local' && kindShown === 'folder') {
                    draftLocal = '';
                    rerender();
                    return;
                }
                setSource(webFor(value, localWeb));
            }
        ),
        ...(shownWeb === 'local'
            ? [
                  el(
                      'div',
                      { class: 'card pad' },
                      folderAllowed
                          ? k.seg(T.web, Object.entries(T.localKinds), kindShown, value => {
                                localKind = value;
                                draftLocal = null;
                                rerender();
                            })
                          : null,
                      el(
                          'div',
                          { class: 'row' },
                          localInput,
                          el('button', { type: 'button', class: 'action primary', onclick: openLocal }, T.open)
                      ),
                      el('p', { class: 'note muted' }, kindShown === 'folder' ? T.folderHelp : T.urlHelp),
                      el('p', { class: 'note muted' }, T.loopbackNote)
                  ),
              ]
            : shownWeb === null
              ? [el('p', { class: 'note muted' }, `${T.now}: ${source.url || T.unknown}`)]
              : []),
    ];

    const match = matchOf({ ...server, screen });
    const names = T.names;
    const matchBox =
        match.state === 'same'
            ? el(
                  'div',
                  { class: 'banner ok', role: 'status' },
                  el('strong', {}, T.same(names[match.engine])),
                  el('p', {}, T.sameText)
              )
            : el(
                  'div',
                  { class: 'banner warn', role: 'status' },
                  el(
                      'strong',
                      {},
                      match.state === 'mismatch' ? T.differ(names[match.screen], names[match.engine]) : T.unknownScreen
                  ),
                  el('p', {}, match.state === 'mismatch' ? T.differText : T.unknownText),
                  match.align
                      ? el(
                            'button',
                            {
                                type: 'button',
                                class: 'action',
                                onclick: () => setSource(webFor(match.align, localWeb)),
                            },
                            T.align(names[match.align])
                        )
                      : null
              );

    const setup = setupOf(server);
    const commands = harnessCommands(T.reposHint);
    const stepMark = (state, number) =>
        el('span', { class: `step-num ${state}`, 'aria-hidden': 'true' }, state === 'done' ? '✓' : String(number));
    const setupCard = setup
        ? el(
              'section',
              { class: 'card setup', 'aria-label': T.prep },
              k.line(T.prep, null, el('span', { class: 'desc' }, T.prepCount(setup.done))),
              el(
                  'div',
                  { class: 'item step' },
                  stepMark(setup.steps[0].state, 1),
                  el(
                      'div',
                      { class: 'grow' },
                      el('span', { class: 'name' }, T.docker),
                      el('span', { class: 'desc' }, T.dockerText)
                  )
              ),
              el(
                  'div',
                  { class: 'item step' },
                  stepMark(setup.steps[1].state, 2),
                  el(
                      'div',
                      { class: 'grow' },
                      el(
                          'span',
                          { class: 'name' },
                          T.harness,
                          el('span', { class: `badge${setup.on ? ' ok' : ''}` }, setup.on ? T.on : T.off)
                      ),
                      el('span', { class: 'desc' }, setup.on ? T.onText(setup.routes) : T.offText),
                      ...(setup.on
                          ? []
                          : [
                                el('pre', { class: 'command' }, commands),
                                el(
                                    'div',
                                    { class: 'row' },
                                    el(
                                        'button',
                                        {
                                            type: 'button',
                                            class: 'action primary',
                                            onclick: () =>
                                                navigator.clipboard
                                                    .writeText(commands)
                                                    .then(() => context.notice(T.copied))
                                                    .catch(k.fail),
                                        },
                                        T.copy
                                    ),
                                    el('button', { type: 'button', class: 'action', onclick: rerender }, T.check)
                                ),
                            ])
                  )
              ),
              el(
                  'div',
                  { class: 'item step' },
                  stepMark(setup.steps[2].state, 3),
                  el(
                      'div',
                      { class: 'grow' },
                      el('span', { class: 'name' }, T.login),
                      el('span', { class: 'desc' }, T.loginText)
                  )
              )
          )
        : null;

    const envFile = view.envFile || {};
    const engine = view.engine || {};
    const origin = ['file', 'local'].includes(envFile.origin) ? envFile.origin : 'build';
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
        (origin === 'local' ? k.set('env.server', stage) : k.set('env.file', null))
            .then(result => changed(result, T.fileCleared))
            .catch(() => null);
    const note = engineNote(T, engine, stage);
    if (engine.reason === 'no_server') advancedOpen = true;

    const kind = draftKind ?? current ?? 'prod';
    const kinds = Object.entries(T.kinds).filter(([value]) => value !== 'folder' || folderAllowed);
    const labelled = kinds.map(([value, label]) =>
        deployedOf(value) && originOf(source.defaultUrl || '') === deployedOf(value)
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
            k.line(T.envFile, T.originNote[origin], el('span', { class: 'tag on' }, T.origins[origin]))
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
        ...serverSection,
        ...webSection,
        matchBox,
        ...(setupCard ? [setupCard] : []),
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
        advanced
    );

    if (setupCard && !setup.on) {
        const stop = k.poll(setupCard, 3000, async () => {
            const next = await k.get();
            if (setupCard.isConnected && next.server?.local?.status === 'on') rerender();
        });
        stopPoll = stop;
    }
};
