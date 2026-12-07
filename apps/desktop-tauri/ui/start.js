(() => {
    const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args);
    const card = document.getElementById('card');

    const TEXT = {
        ko: {
            connecting: 'DoU에 연결하는 중…',
            starting: 'DoU를 켜는 중…',
            failedTitle: 'DoU에 연결하지 못했어요',
            failedLead: '인터넷 연결을 확인해 주세요. 잠시 뒤 저절로 다시 연결해요.',
            retry: '다시 시도',
            failedCall: '요청하지 못했어요. 잠시 뒤 다시 해 보세요.',
            gaveUpLead:
                '이 컴퓨터의 dou가 게스트 시작을 모르는 버전이에요. dou를 업데이트하거나, Studio의 에이전트 탭(⌘⇧A, Ctrl+Shift+A)에서 계정을 연결해 주세요.',
        },
        en: {
            connecting: 'Connecting to DoU…',
            starting: 'Starting DoU…',
            failedTitle: 'Could not connect to DoU',
            failedLead: 'Check the internet connection. DoU tries again by itself in a moment.',
            retry: 'Try again',
            failedCall: 'That did not go through. Try again in a moment.',
            gaveUpLead:
                'The dou on this computer is too old to start as a guest. Update dou, or connect an account from the Agent tab in Studio (⌘⇧A, Ctrl+Shift+A).',
        },
    };
    let lang = (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en';
    let t = TEXT[lang];
    const useLang = next => {
        if (!TEXT[next]) return;
        lang = next;
        t = TEXT[lang];
        document.documentElement.lang = lang;
    };
    useLang(lang);

    const el = (tag, attrs = {}, ...children) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        for (const child of children) if (child !== null && child !== undefined) node.append(child);
        return node;
    };

    let notice = '';
    let view = { kind: 'connecting' };

    const retry = () => {
        notice = '';
        view = { kind: 'connecting' };
        render();
        invoke('start_retry')
            .catch(() => {
                notice = t.failedCall;
            })
            .then(refresh);
    };

    const render = () => {
        const parts = [];
        if (view.kind === 'failed' || view.kind === 'gave-up') {
            const button = el('button', { type: 'button' }, t.retry);
            button.addEventListener('click', retry);
            parts.push(
                el('h1', {}, t.failedTitle),
                el('p', { class: 'muted' }, view.kind === 'gave-up' ? t.gaveUpLead : t.failedLead),
                view.message ? el('p', { class: 'muted small' }, String(view.message)) : null,
                button
            );
        } else {
            parts.push(
                el('div', { class: 'spinner', 'aria-hidden': 'true' }),
                el('p', {}, view.kind === 'engine-off' ? t.starting : t.connecting)
            );
        }
        if (notice) parts.push(el('p', { class: 'bad' }, notice));
        card.replaceChildren(...parts);
    };

    const refresh = () =>
        invoke('start_state')
            .then(next => {
                useLang(next.lang);
                view = next;
            })
            .catch(() => {
                view = { kind: 'engine-off' };
            })
            .then(render);

    render();
    refresh();
    setInterval(refresh, 1000);
})();
