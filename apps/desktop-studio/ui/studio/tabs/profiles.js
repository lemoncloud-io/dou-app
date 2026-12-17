import { sourceNotes } from './env.js';
import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '프로필',
        lead: '이 컴퓨터의 DoU 프로필. 프로필마다 계정, 기기, 저장소가 따로다.',
        statuses: { shown: '화면에', open: '열림', elsewhere: '다른 창에서 실행', stopped: '정지' },
        noServer: stage => `엔진이 ${stage} 서버 주소를 모른다. 환경 탭에서 env 파일을 지정한다.`,
        focused: '포커스',
        hubDefault: '허브 기본',
        hubDefaultTip: 'Claude가 프로필을 고르지 않으면 이 프로필로 보낸다.',
        starting: '시작 프로필',
        startingTip: 'Studio를 연 프로필이다. Studio를 끝낼 때만 닫힌다.',
        guest: '게스트',
        signedOut: '로그인 전',
        noAccount: '엔진이 꺼져 있어 계정을 읽지 못했다',
        show: '보이기',
        close: '닫기',
        more: name => `${name} 더 보기`,
        rename: '이름 바꾸기',
        remove: '삭제…',
        renameHint: '비우면 기본 이름으로 돌아간다. Enter로 저장, Esc로 취소.',
        deleteTitle: name => `${name}을(를) 삭제할까?`,
        deleteBody: folder =>
            `${folder} 폴더의 로그인, 저장소, 설정이 모두 지워지고 Claude와 Codex 등록도 빠진다. 열려 있으면 먼저 닫는다. 되돌릴 수 없다.`,
        deleteYes: '닫고 삭제',
        cancel: '취소',
        deleted: name => `${name}을(를) 삭제했다`,
        closed: name => `${name}을(를) 닫았다`,
        none: '프로필이 없다',
        oneWindow: '이 macOS에서는 창 하나에 프로필 하나만 연다.',
        newTitle: '새 프로필',
        newName: '이름 (선택)',
        profileKind: '종류',
        profileKinds: { 'dou-web': 'DoU 웹', 'mini-app': '미니앱' },
        profileKindNote: {
            'dou-web': 'DoU 웹을 확인한다. 테마 · 앱 설정 · 알림 탭이 보인다.',
            'mini-app':
                '미니앱을 만든다. 미니앱 · 권한 · 키 · 배포 · 등록 탭이 보인다. 만든 뒤에는 종류를 바꾸지 못한다.',
        },
        miniApp: '미니앱',
        miniAppTip: '미니앱 프로필',
        stage: 'Stage',
        source: '웹',
        kinds: { prod: '배포 prod 웹', dev: '배포 dev 웹', url: '로컬 주소' },
        urlHint: 'http://localhost:5003',
        otherBuild: (stage, build) =>
            `이 Studio는 ${build} 빌드라서 ${stage} 프로필은 전화번호로 로그인하고 푸시를 받지 않는다.`,
        create: '만들기',
        creating: '만드는 중…',
        created: name => `${name}을(를) 만들었다`,
        needUrl: 'http://localhost 주소를 적는다',
        local: 'local',
        localTip: '로컬 웹, 이번 실행 동안만',
    },
    en: {
        title: 'Profiles',
        lead: 'The DoU profiles on this computer. Each has its own account, device and storage.',
        statuses: { shown: 'On screen', open: 'Open', elsewhere: 'Running in another window', stopped: 'Stopped' },
        noServer: stage => `The engine has no ${stage} server address. Choose an env file in the Environment tab.`,
        focused: 'focused',
        hubDefault: 'Hub default',
        hubDefaultTip: 'Claude sends calls here when it names no profile.',
        starting: 'Starting profile',
        startingTip: 'This profile opened Studio. It closes only when Studio quits.',
        guest: 'Guest',
        signedOut: 'Not signed in',
        noAccount: 'The engine is off, so the account is unknown',
        show: 'Show',
        close: 'Close',
        more: name => `More for ${name}`,
        rename: 'Rename',
        remove: 'Delete…',
        renameHint: 'Leave it empty for the default name. Enter saves, Esc cancels.',
        deleteTitle: name => `Delete ${name}?`,
        deleteBody: folder =>
            `Everything in ${folder} goes: its sign-in, storage and settings, and its Claude and Codex registrations. An open profile is closed first. This cannot be undone.`,
        deleteYes: 'Close and delete',
        cancel: 'Cancel',
        deleted: name => `Deleted ${name}`,
        closed: name => `Closed ${name}`,
        none: 'No profiles',
        oneWindow: 'This macOS opens one profile per window.',
        newTitle: 'New profile',
        newName: 'Name (optional)',
        profileKind: 'Kind',
        profileKinds: { 'dou-web': 'DoU web', 'mini-app': 'Mini-app' },
        profileKindNote: {
            'dou-web': 'Checks the DoU web. Shows the Theme, App settings and Notifications tabs.',
            'mini-app':
                'Builds a mini-app. Shows the Mini-app, Permissions, Keys, Deploy and Register tabs. The kind cannot be changed later.',
        },
        miniApp: 'mini-app',
        miniAppTip: 'Mini-app profile',
        stage: 'Stage',
        source: 'Web',
        kinds: { prod: 'Deployed prod web', dev: 'Deployed dev web', url: 'Local address' },
        urlHint: 'http://localhost:5003',
        otherBuild: (stage, build) =>
            `This Studio is a ${build} build, so a ${stage} profile signs in with a phone number and gets no push.`,
        create: 'Create',
        creating: 'Creating…',
        created: name => `Created ${name}`,
        needUrl: 'Enter an http://localhost address',
        local: 'local',
        localTip: 'Local web, this run only',
    },
};

const STATUS_KIND = { shown: 'ok', open: 'kind-read', elsewhere: 'warn', stopped: '' };
const REFRESH_MS = 5_000;
const folderOf = dir => dir.split(/[\\/]/).filter(Boolean).pop() || dir;

let renaming = null;
let draft = null;

let repaintCard = () => undefined;

export const openCreate = build => {
    draft = draft || {
        stage: build === 'prod' || build === 'dev' ? build : null,
        profileKind: 'dou-web',
        kind: null,
        url: '',
        name: '',
        busy: false,
    };
};

export const confirmDelete = async (row, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const yes = await window.douConfirm?.ask({
        title: T.deleteTitle(row.name),
        body: T.deleteBody(folderOf(row.dir)),
        confirm: T.deleteYes,
        cancel: T.cancel,
    });
    if (!yes) return false;
    try {
        await k.invoke('studio_profile_delete', { dir: row.dir });
        context.notice(T.deleted(row.name));
        return true;
    } catch (error) {
        k.fail(error);
        return false;
    }
};

const accountText = (T, account) => {
    if (!account) return T.noAccount;
    if (!account.signedIn) return T.signedOut;
    const who = account.guest ? T.guest : account.userName || T.signedOut;
    return account.cloudName ? `${who} · ${account.cloudName}` : who;
};

export const render = async (container, context) => {
    const k = kit(context);
    const T = k.pick(TEXT);
    const { el } = k;
    const list = el('div', { class: 'card profile-list' });
    const note = el('p', { class: 'note muted', hidden: true }, T.oneWindow);

    const run = (work, done) =>
        work()
            .then(value => {
                if (done) context.notice(done);
                return value;
            })
            .catch(k.fail)
            .finally(() => refresh());

    const renameField = row => {
        const input = el('input', {
            type: 'text',
            class: 'filter-input profile-rename',
            maxlength: '40',
            spellcheck: 'false',
            value: row.name,
            'aria-label': T.rename,
            'data-tip': T.renameHint,
        });
        const finish = () => {
            renaming = null;
            refresh();
        };
        input.addEventListener('keydown', event => {
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                finish();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                k.invoke('studio_profile_rename', { dir: row.dir, name: input.value }).catch(k.fail).finally(finish);
            }
        });
        input.addEventListener('blur', () => setTimeout(() => renaming === row.dir && finish(), 0));
        setTimeout(() => {
            input.focus();
            input.select();
        }, 0);
        return input;
    };

    const line = row => {
        const tags = [
            row.default ? el('span', { class: 'tag on', 'data-tip': T.hubDefaultTip }, T.hubDefault) : null,
            row.starting ? el('span', { class: 'tag', 'data-tip': T.startingTip }, T.starting) : null,
            row.stage === 'prod' || row.stage === 'dev'
                ? el('span', { class: 'build-badge profile-stage', 'data-build': row.stage }, row.stage)
                : null,
            row.loopback
                ? el(
                      'span',
                      { class: 'build-badge profile-stage', 'data-build': 'local', 'data-tip': T.localTip },
                      T.local
                  )
                : null,
            row.kind === 'mini-app' ? el('span', { class: 'tag', 'data-tip': T.miniAppTip }, T.miniApp) : null,
        ];
        const name =
            renaming === row.dir
                ? renameField(row)
                : el('span', { class: 'name' }, row.name, row.focused ? ` · ${T.focused}` : '');
        const more = window.douConfirm?.moreButton(T.more(row.name), () => [
            {
                label: T.rename,
                run: () => {
                    renaming = row.dir;
                    paint(lastRows);
                },
            },
            ...(row.deletable && row.status !== 'elsewhere'
                ? [
                      {
                          label: T.remove,
                          danger: true,
                          run: () => confirmDelete(row, context).then(() => refresh()),
                      },
                  ]
                : []),
        ]);
        const dot = el('span', { class: 'profile-dot', 'aria-hidden': 'true' });
        dot.style.setProperty('--profile-color', row.color || 'var(--line-strong)');
        return el(
            'div',
            { class: 'item profile-row', 'data-dir': row.dir, 'data-status': row.status },
            dot,
            el(
                'div',
                { class: 'grow' },
                el('span', { class: 'profile-row-head' }, name, ...tags),
                el('span', { class: 'desc' }, `${folderOf(row.dir)} · ${accountText(T, row.account)}`),
                row.engine?.reason === 'no_server'
                    ? el('span', { class: 'desc warn' }, T.noServer(row.stage || 'dev'))
                    : null
            ),
            el('span', { class: 'badge ' + (STATUS_KIND[row.status] || '') }, T.statuses[row.status] || row.status),
            el(
                'div',
                { class: 'profile-actions' },
                row.status === 'shown' && row.focused
                    ? null
                    : el(
                          'button',
                          {
                              type: 'button',
                              class: 'action',
                              onclick: () => run(() => k.invoke('studio_profile_show', { dir: row.dir })),
                          },
                          T.show
                      ),
                row.closable
                    ? el(
                          'button',
                          {
                              type: 'button',
                              class: 'action',
                              onclick: () =>
                                  run(() => k.invoke('studio_profile_close', { dir: row.dir }), T.closed(row.name)),
                          },
                          T.close
                      )
                    : null,
                more
            )
        );
    };

    let build = null;
    const form = el('div', { class: 'card profile-new', hidden: true });

    const create = () => {
        const stage = draft.stage || build || 'prod';
        const kind = draft.kind || stage;
        const source = kind === 'url' ? draft.url.trim() : kind;
        if (!source) {
            k.fail(T.needUrl);
            return;
        }
        draft.busy = true;
        paintForm();
        const name = draft.name.trim();
        k.invoke('studio_profile_create', { stage, source, name: name || null, kind: draft.profileKind })
            .then(answer => {
                draft = null;
                context.notice(T.created(name || folderOf(answer?.dir || '')));
            })
            .catch(error => {
                if (draft) draft.busy = false;
                k.fail(error);
            })
            .finally(() => repaintCard());
    };

    const paintForm = () => {
        form.hidden = !draft;
        if (!draft) {
            form.replaceChildren();
            return;
        }
        const stage = draft.stage || build || 'prod';
        const kind = draft.kind || stage;
        const pick = key => value => {
            draft[key] = value;
            paintForm();
        };
        const name = el('input', {
            type: 'text',
            class: 'filter-input wide',
            maxlength: '40',
            spellcheck: 'false',
            placeholder: T.newName,
            'aria-label': T.newName,
            value: draft.name,
            disabled: draft.busy,
            oninput: () => {
                draft.name = name.value;
            },
        });
        const url = el('input', {
            type: 'text',
            class: 'filter-input wide',
            spellcheck: 'false',
            placeholder: T.urlHint,
            'aria-label': T.kinds.url,
            value: draft.url,
            disabled: draft.busy,
            oninput: () => {
                draft.url = url.value;
            },
        });
        form.replaceChildren(
            el('h2', {}, T.newTitle),
            name,
            k.line(
                T.profileKind,
                T.profileKindNote[draft.profileKind],
                k.seg(T.profileKind, Object.entries(T.profileKinds), draft.profileKind, pick('profileKind'), draft.busy)
            ),
            k.line(
                T.stage,
                build && stage !== build ? T.otherBuild(stage, build) : null,
                k.seg(
                    T.stage,
                    [
                        ['prod', 'prod'],
                        ['dev', 'dev'],
                    ],
                    stage,
                    pick('stage'),
                    draft.busy
                )
            ),
            k.seg(T.source, Object.entries(T.kinds), kind, pick('kind'), draft.busy),
            ...(kind === 'url' ? [url] : []),
            ...sourceNotes(context, kind, stage, kind === 'url' ? draft.url : ''),
            el(
                'div',
                { class: 'row' },
                el(
                    'button',
                    { type: 'button', class: 'action primary', disabled: draft.busy, onclick: create },
                    draft.busy ? T.creating : T.create
                ),
                el(
                    'button',
                    {
                        type: 'button',
                        class: 'action',
                        disabled: draft.busy,
                        onclick: () => {
                            draft = null;
                            paintForm();
                        },
                    },
                    T.cancel
                )
            )
        );
    };

    let lastRows = [];
    const paint = rows => {
        lastRows = rows;
        list.replaceChildren(...(rows.length ? rows.map(line) : [el('div', { class: 'item muted' }, T.none)]));
    };

    const refresh = async () => {
        if (renaming || !k.live(list)) return;
        const answer = await k.invoke('studio_profiles_all').catch(error => {
            k.fail(error);
            return null;
        });
        if (!answer || renaming) return;
        note.hidden = answer.sharesWindow !== false;
        if (answer.build === 'prod' || answer.build === 'dev') {
            const first = build === null;
            build = answer.build;
            if (first && draft && !draft.stage) paintForm();
        }
        paint(Array.isArray(answer.profiles) ? answer.profiles : []);
    };

    repaintCard = () => {
        paintForm();
        refresh();
    };
    paintForm();
    container.replaceChildren(...k.head(T.title, T.lead), form, list, note);
    k.poll(list, REFRESH_MS, refresh);
};
