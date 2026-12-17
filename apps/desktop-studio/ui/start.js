(() => {
    const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args);
    const card = document.getElementById('card');

    const TEXT = {
        ko: {
            connecting: 'DoU에 연결하는 중…',
            starting: 'DoU를 켜는 중…',
            failedTitle: 'DoU 연결 실패',
            failedLead: '인터넷 연결을 확인해야 한다. 잠시 뒤 자동으로 다시 연결한다.',
            retry: '다시 시도',
            failedCall: '요청하지 못했다. 잠시 뒤 다시 시도해야 한다.',
            gaveUpLead:
                '이 컴퓨터의 dou는 게스트 시작을 지원하지 않는 버전이다. dou를 업데이트하거나 Studio의 에이전트 탭(⌘⇧A, Ctrl+Shift+A)에서 계정을 연결해야 한다.',
            noServerTitle: '이 프로필의 엔진이 서버 주소를 모른다',
            noServerLead: stage =>
                `이 빌드에는 ${stage} 서버 주소가 없다. Studio 패널의 환경 탭 고급 설정에서 이 프로필의 env 파일을 지정하면 엔진이 다시 뜬다.`,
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
            noServerTitle: "This profile's engine has no server address",
            noServerLead: stage =>
                `This build has no ${stage} server address. Choose an env file for this profile under Advanced in the Environment tab of the Studio panel and the engine starts again.`,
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
        if (view.kind === 'no-server') {
            parts.push(el('h1', {}, t.noServerTitle), el('p', { class: 'muted' }, t.noServerLead(view.stage || 'dev')));
        } else if (view.kind === 'failed' || view.kind === 'gave-up') {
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
