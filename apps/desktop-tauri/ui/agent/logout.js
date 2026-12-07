(() => {
    const A = window.douAgent;
    if (!A) return;
    const { invoke, el } = A;

    const TEXT = {
        ko: {
            title: { logout: '로그아웃할까요?', switch: '계정을 바꿀까요?' },
            lead: '이 컴퓨터에서 이 계정의 기록을 지워요. 다른 사람이 같은 컴퓨터를 써도 보이지 않게요.',
            counting: '지울 것을 세는 중…',
            history: '요청 기록',
            historyTip: '요청 탭의 기록 열에 있는 대화예요.',
            transcripts: 'Agent 대화 원본',
            transcriptsTip: 'Agent(Claude Code)가 이 요청들을 하며 이 컴퓨터에 남긴 대화 파일이에요.',
            activity: '활동 기록',
            activityTip: '활동 탭에 쌓인, Claude가 DoU에서 한 일이에요.',
            pairFailed: m =>
                `기록을 지웠어요. 새 계정 로그인을 시작하지 못했어요 — 연결 탭에서 [로그인]을 눌러 주세요. (${m})`,
            unsafe: 'dou가 세기만 하지 않고 바로 지웠어요. dou를 업데이트하세요.',
            count: n => (n > 0 ? `${n}개 지워요` : '없어요'),
            some: n => (n > 0 ? '지워요' : '없어요'),
            keep: {
                logout: '권한 설정과 Claude Code 연결은 남아요. 로그아웃하면 게스트로 돌아가요.',
                switch: '권한 설정과 Claude Code 연결은 남아요. 지운 뒤 새 계정으로 로그인해요.',
            },
            cancel: '취소',
            confirm: { logout: '지우고 로그아웃', switch: '지우고 계정 바꾸기' },
            confirmTip: '되돌릴 수 없어요',
            working: '지우는 중…',
            done: { logout: '로그아웃했어요. 기록을 지웠어요.', switch: '기록을 지웠어요. 새 계정으로 로그인하세요.' },
            update: 'dou를 업데이트하세요. 지금 dou는 기록을 지우고 로그아웃하지 못해요.',
            busy: 'Agent가 요청을 하는 중이에요. 끝나거나 [멈추기]를 누른 뒤 다시 하세요.',
            failed: m => `하지 못했어요. 잠시 뒤 다시 해 보세요. (${m})`,
        },
        en: {
            title: { logout: 'Sign out?', switch: 'Switch account?' },
            lead: 'Deletes this account’s history on this computer, so someone else using it cannot see it.',
            counting: 'Counting what goes…',
            history: 'Request history',
            historyTip: 'The conversations in the request tab’s history column.',
            transcripts: 'Agent transcripts',
            transcriptsTip: 'The files the Agent (Claude Code) left on this computer for these requests.',
            activity: 'Activity',
            activityTip: 'What Claude did in DoU, as listed on the Activity page.',
            pairFailed: m =>
                `History deleted. Sign-in with the new account did not start — press Sign in on Connection. (${m})`,
            unsafe: 'dou deleted instead of only counting. Update dou.',
            count: n => (n > 0 ? `${n} deleted` : 'None'),
            some: n => (n > 0 ? 'Deleted' : 'None'),
            keep: {
                logout: 'Permissions and the Claude Code connection stay. You go back to the guest.',
                switch: 'Permissions and the Claude Code connection stay. Then sign in with the new account.',
            },
            cancel: 'Cancel',
            confirm: { logout: 'Delete and sign out', switch: 'Delete and switch' },
            confirmTip: 'This cannot be undone',
            working: 'Deleting…',
            done: {
                logout: 'Signed out. The history is deleted.',
                switch: 'History deleted. Sign in with the new account.',
            },
            update: 'Update dou. The dou you have cannot delete the history and sign out yet.',
            busy: 'The Agent is on a request. Wait for it or press Stop, then try again.',
            failed: m => `That did not work. Try again in a moment. (${m})`,
        },
    };
    const t = () => TEXT[A.lang()] || TEXT.en;

    let D = null;

    const row = (label, tip, value) => {
        const name = el('span', { class: 'logout-name', tabindex: '0' }, label);
        name.dataset.tip = tip;
        return el('div', { class: 'logout-row' }, name, el('strong', {}, value));
    };

    const paint = () => {
        if (!D) return;
        const T = t();
        const kind = D.kind;
        const body = [];
        if (D.error) body.push(el('p', { class: 'logout-error', role: 'alert' }, D.error));
        if (D.counts) {
            body.push(
                el(
                    'div',
                    { class: 'logout-list' },
                    row(T.history, T.historyTip, T.count(Number(D.counts.history) || 0)),
                    row(T.transcripts, T.transcriptsTip, T.some(Number(D.counts.transcripts) || 0)),
                    D.counts.activity == null
                        ? null
                        : row(T.activity, T.activityTip, T.count(Number(D.counts.activity) || 0))
                ),
                el('p', { class: 'muted logout-keep' }, T.keep[kind])
            );
        } else if (!D.error) {
            body.push(
                el('p', { class: 'busy' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), ' ' + T.counting)
            );
        }
        const confirm = A.button(D.working ? T.working : T.confirm[kind], () => run(), true, !D.counts || D.working);
        confirm.classList.add('danger');
        confirm.dataset.tip = T.confirmTip;
        const cancel = A.button(T.cancel, () => close(), false, D.working);
        D.dialog.replaceChildren(
            el('h2', { id: 'logout-title' }, T.title[kind]),
            el('p', { class: 'muted' }, T.lead),
            ...body,
            el('div', { class: 'row actions' }, cancel, confirm)
        );
        D.cancel = cancel;
        D.confirm = confirm;
    };

    const close = () => {
        if (!D || D.working) return;
        D.layer.remove();
        D.back?.focus?.();
        D = null;
    };

    const run = async () => {
        if (!D || D.working || !D.counts) return;
        if (window.douAsk?.busy?.()) {
            D.error = t().busy;
            paint();
            return;
        }
        D.working = true;
        D.error = null;
        paint();
        const kind = D.kind;
        try {
            await invoke('agent_logout', { dryRun: false });
            let pairError = null;
            if (kind === 'switch') await invoke('agent_pair_start').catch(error => (pairError = error));
            D.working = false;
            close();
            A.notice(pairError ? t().pairFailed(String(pairError)) : t().done[kind], Boolean(pairError));
            A.show('connection');
        } catch (error) {
            if (!D) return;
            D.working = false;
            D.error = /update_needed/.test(String(error)) ? t().update : t().failed(String(error));
            paint();
        }
    };

    const open = async (kind = 'logout') => {
        if (D) return;
        const dialog = el('div', {
            class: 'logout-dialog',
            role: 'alertdialog',
            'aria-modal': 'true',
            'aria-labelledby': 'logout-title',
        });
        const layer = el(
            'div',
            {
                class: 'logout-layer',
                onclick: event => {
                    if (event.target === layer) close();
                },
            },
            dialog
        );
        D = { kind, dialog, layer, counts: null, error: null, working: false, back: document.activeElement };
        document.body.append(layer);
        paint();
        D.cancel.focus();
        try {
            const counts = await invoke('agent_logout', { dryRun: true });
            if (!D) return;
            if (counts?.done === true) {
                D.error = t().unsafe;
                A.show('connection');
            } else D.counts = counts;
        } catch (error) {
            if (!D) return;
            D.error = /update_needed/.test(String(error)) ? t().update : t().failed(String(error));
        }
        paint();
        D.cancel?.focus();
    };

    document.addEventListener(
        'keydown',
        event => {
            if (!D) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
            } else if (event.key === 'Tab') {
                const items = [...D.dialog.querySelectorAll('button:not(:disabled), [tabindex="0"]')];
                if (!items.length) return;
                const first = items[0];
                const last = items[items.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                } else if (!D.dialog.contains(document.activeElement)) {
                    event.preventDefault();
                    first.focus();
                }
            }
        },
        true
    );

    window.douLogout = { open };
})();
