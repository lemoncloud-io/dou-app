import { kit } from './kit.js';

const TEXT = {
    ko: {
        title: '프로필',
        lead: '이 컴퓨터의 DoU 프로필. 프로필마다 계정, 기기, 저장소가 따로다.',
        statuses: { shown: '화면에', open: '열림', elsewhere: '다른 창에서 실행', stopped: '정지' },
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
    },
    en: {
        title: 'Profiles',
        lead: 'The DoU profiles on this computer. Each has its own account, device and storage.',
        statuses: { shown: 'On screen', open: 'Open', elsewhere: 'Running in another window', stopped: 'Stopped' },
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
    },
};

const STATUS_KIND = { shown: 'ok', open: 'kind-read', elsewhere: 'warn', stopped: '' };
const REFRESH_MS = 5_000;
const folderOf = dir => dir.split(/[\\/]/).filter(Boolean).pop() || dir;

let renaming = null;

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
                el('span', { class: 'desc' }, `${folderOf(row.dir)} · ${accountText(T, row.account)}`)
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
        paint(Array.isArray(answer.profiles) ? answer.profiles : []);
    };

    container.replaceChildren(...k.head(T.title, T.lead), list, note);
    k.poll(list, REFRESH_MS, refresh);
};
