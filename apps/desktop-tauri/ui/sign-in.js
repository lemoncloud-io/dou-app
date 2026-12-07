(() => {
    const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args);
    const card = document.getElementById('card');

    const TEXT = {
        ko: {
            signInTitle: 'DoU 계정으로 로그인',
            signInLead: '여기서 로그인하면 DoU 창과 Agent 창이 함께 로그인돼요.',
            signInStart: '로그인 시작',
            requesting: '코드를 받는 중…',
            applying: '승인됐어요. 로그인하는 중…',
            done: '로그인했어요. 방을 여는 중…',
            waitingTitle: '폰으로 QR을 찍거나 코드를 승인하세요',
            waitingLead: '폰의 DoU 앱에 “컴퓨터에서 로그인하려고 해요” 알림이 와요. 같은 코드인지 보고 승인을 눌러요.',
            scanQr: '폰 카메라로 찍기',
            or: '또는',
            remaining: s => `승인을 기다리는 중 · ${Math.floor(s / 60)}분 ${s % 60}초 남음`,
            cancel: '취소',
            pairFailed: '로그인하지 못했어요.',
            starting: 'DoU를 켜는 중…',
            failedCall: '요청하지 못했어요. 잠시 뒤 다시 해 보세요.',
        },
        en: {
            signInTitle: 'Sign in with your DoU account',
            signInLead: 'Signing in here signs in both this window and the Agent window.',
            signInStart: 'Sign in',
            requesting: 'Getting a code…',
            applying: 'Approved. Signing in…',
            done: 'Signed in. Opening your rooms…',
            waitingTitle: 'Scan the QR or approve the code on your phone',
            waitingLead:
                'The DoU app on your phone shows a sign-in request. Check that the code matches, then approve.',
            scanQr: 'Scan with the phone camera',
            or: 'or',
            remaining: s => `Waiting for approval · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`,
            cancel: 'Cancel',
            pairFailed: 'Sign-in did not finish.',
            starting: 'Starting DoU…',
            failedCall: 'That did not go through. Try again in a moment.',
        },
    };
    const lang = (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en';
    const t = TEXT[lang];
    document.documentElement.lang = lang;

    const el = (tag, attrs = {}, ...children) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        for (const child of children) if (child !== null && child !== undefined) node.append(child);
        return node;
    };
    const button = (label, onClick) => {
        const node = el('button', { type: 'button' }, label);
        node.addEventListener('click', onClick);
        return node;
    };
    const qrNode = svg => {
        const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
        if (parsed.nodeName !== 'svg') return null;
        parsed.setAttribute('role', 'img');
        parsed.setAttribute('aria-label', t.scanQr);
        return el('div', { class: 'qr' }, document.importNode(parsed, true));
    };
    const spacedCode = code => (code.length === 8 ? code.slice(0, 4) + ' ' + code.slice(4) : code);

    let notice = '';
    let pairing = { kind: 'idle' };
    const act = command => () => {
        notice = '';
        invoke(command)
            .catch(() => {
                notice = t.failedCall;
            })
            .then(refresh);
    };

    const render = () => {
        const left = Math.max(0, Math.round(((pairing.expiredAt || 0) - Date.now()) / 1000));
        const parts = [];
        if (pairing.kind === 'engine-off') {
            parts.push(el('p', { class: 'muted' }, t.starting));
        } else if (pairing.kind === 'waiting') {
            parts.push(
                el('h1', {}, t.waitingTitle),
                el('p', { class: 'muted' }, t.waitingLead),
                pairing.qr ? qrNode(pairing.qr) : null,
                pairing.qr ? el('span', { class: 'or' }, t.or) : null,
                el('div', { class: 'code', 'aria-label': pairing.code }, spacedCode(pairing.code || '')),
                pairing.expiredAt ? el('p', { class: 'muted' }, t.remaining(left)) : null,
                button(t.cancel, act('sign_in_cancel'))
            );
        } else if (pairing.kind === 'starting' || pairing.kind === 'applying' || pairing.kind === 'done') {
            parts.push(el('p', {}, t[pairing.kind === 'starting' ? 'requesting' : pairing.kind]));
        } else {
            parts.push(el('h1', {}, t.signInTitle), el('p', { class: 'muted' }, t.signInLead));
            if (pairing.kind === 'failed') {
                parts.push(el('p', { class: 'bad' }, t.pairFailed + (pairing.message ? ' ' + pairing.message : '')));
            }
            parts.push(button(t.signInStart, act('sign_in_start')));
        }
        if (notice) parts.push(el('p', { class: 'bad' }, notice));
        card.replaceChildren(...parts);
    };

    const refresh = () =>
        invoke('sign_in_state')
            .then(next => {
                pairing = next;
            })
            .catch(() => {
                pairing = { kind: 'engine-off' };
            })
            .then(render);

    render();
    refresh();
    setInterval(refresh, 1000);
})();
