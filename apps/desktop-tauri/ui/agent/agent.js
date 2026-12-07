(() => {
    const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args);
    const $ = id => document.getElementById(id);

    const TEXT = {
        ko: {
            language: '언어',
            languages: { auto: '시스템 설정', ko: '한국어', en: 'English' },
            tabConnection: '연결',
            tabPermissions: '권한',
            tabActivity: '활동',
            openMain: 'DoU 창 열기',
            signInTitle: 'DoU 계정으로 로그인',
            signInLead: '로그인하면 Claude가 내 방의 대화를 읽고, 내가 허락할 때 글을 올려요.',
            signInStart: '로그인 시작',
            signInAgain: '다른 계정으로 로그인',
            requesting: '코드를 받는 중…',
            applying: '승인됐어요. 로그인하는 중…',
            waitingTitle: '폰으로 QR을 찍거나 코드를 승인하세요',
            waitingLead: '폰의 DoU 앱에 “컴퓨터에서 로그인하려고 해요” 알림이 와요. 같은 코드인지 보고 승인을 눌러요.',
            scanQr: '폰 카메라로 찍기',
            or: '또는',
            remaining: s => `승인을 기다리는 중 · ${Math.floor(s / 60)}분 ${s % 60}초 남음`,
            openApprove: 'DoU 창에서 승인하기',
            cancel: '취소',
            pairFailed: '로그인하지 못했어요.',
            noServer:
                '이 DoU 빌드에는 서버 주소가 없어요. 서버 주소가 든 빌드를 설치하거나, 개발용이면 프로필 폴더에 dou.env를 넣어 주세요.',
            account: 'DoU 계정',
            accountHelp: '어느 DoU 서버에 붙어 있는지예요. 바꾸려면 다시 로그인해요.',
            running: 'DoU가 켜져 있어요',
            starting: 'DoU를 켜는 중…',
            stopped: 'DoU가 꺼져 있어요',
            signedOut: 'DoU가 켜져 있어요 · 로그인 전',
            failed: m => `DoU가 멈췄어요: ${m}`,
            claude: 'Claude 연결',
            claudeCode: 'Claude Code',
            claudeDesktop: 'Claude 데스크톱',
            codeHelp: '이 컴퓨터의 Claude Code에 DoU를 더해요. Claude가 방을 읽고, 허락받고 글을 올려요.',
            desktopHelp: 'Claude 데스크톱 설정에 DoU를 더해요. 더한 뒤 Claude 데스크톱을 다시 켜요.',
            registered: '연결됨',
            notRegistered: '설치돼 있어요',
            notInstalled: '이 컴퓨터에 없어요',
            different: '다른 DoU가 연결돼 있어요',
            unknown: '확인하지 못했어요',
            connect: '연결하기',
            disconnect: '연결 끊기',
            copyCommand: '명령 복사',
            copied: '복사했어요.',
            engineDown: 'DoU가 켜지면 볼 수 있어요.',
            accessTitle: 'Claude가 할 수 있는 일',
            accessHelp: '끔이면 Claude는 DoU를 전혀 볼 수 없어요. 넓히면 확인 창이 한 번 더 떠요.',
            access: {
                off: '끔 — 아무것도 보지 않아요',
                read: '읽기만 — 방과 메시지를 읽어요',
                write: '올리기까지 — 고른 방에 글을 올려요',
                full: '모두 — 미니앱 · 화면 도구까지 써요',
            },
            readRooms: 'Claude가 읽을 수 있는 방',
            readRoomsHelp: 'Claude가 대화를 읽을 수 있는 방이에요. 읽기만 하고 글은 올리지 않아요.',
            everyRoom: '모든 방 · 새로 들어간 방도 포함',
            pickedRooms: '고른 방만',
            writeRooms: 'Claude가 글을 올릴 수 있는 방',
            writeRoomsHelp: '여기 있는 방에만 Claude가 글을 올릴 수 있어요. 그래도 올릴 때마다 채팅에서 먼저 물어봐요.',
            noRooms: '방이 없어요.',
            roomsNeedEngine: 'DoU에 로그인하고 읽기를 켜면 방 목록이 보여요.',
            speed: '올리기 횟수 제한',
            speedHelp: 'Claude가 너무 자주 올리지 않게 막아요.',
            perMinute: '1분에',
            perHour: '1시간에',
            times: '번',
            save: '저장',
            revert: '되돌리기',
            saved: '저장했어요.',
            filters: { all: '전체', read: '읽음', post: '올림', screen: '화면', other: '기타' },
            badges: { read: '읽음', post: '올림', screen: '화면', other: '요청' },
            noActivity: '아직 기록이 없어요. Claude가 DoU를 쓰면 여기에 시간순으로 쌓여요.',
            activityNote: 'DoU를 다시 켜면 기록이 지워져요. 메시지 내용은 남기지 않아요.',
            blocked: code =>
                '막힘 · ' +
                ({
                    not_allowed: '허락하지 않은 방이에요',
                    tier_read_only: '읽기만 허락돼 있어요',
                    rate_limited: '올리기 횟수 제한에 걸렸어요',
                    bad_params: '요청이 잘못됐어요',
                    shell_unavailable: 'DoU 창이 꺼져 있었어요',
                    shell_timeout: 'DoU 창이 답하지 않았어요',
                }[code] || code),
            aRoom: '어느 방',
            say: {
                rooms_list: () => '방 목록을 봤어요',
                clouds_list: () => '서버 목록을 봤어요',
                messages_read: r => `${r}의 메시지를 읽었어요`,
                thread_read: r => `${r}의 스레드를 읽었어요`,
                messages_search: () => '메시지를 검색했어요',
                room_members: r => `${r}의 멤버를 봤어요`,
                unread_digest: () => '안 읽은 소식을 확인했어요',
                events_list: () => '새 소식을 확인했어요',
                events_wait: () => '새 소식을 기다렸어요',
                message_send: r => `${r}에 글을 올렸어요`,
                thread_reply: r => `${r}의 스레드에 답했어요`,
                mention_send: r => `${r}에서 멘션을 보냈어요`,
                reaction_set: r => `${r}에 반응을 남겼어요`,
                settings_get: () => '허락받은 범위를 확인했어요',
                settings_update: () => '허락 범위를 바꿔 달라고 했어요',
                screenshot: () => 'DoU 창을 캡처했어요',
                app_reload: () => 'DoU 창을 새로 고쳤어요',
                app_source: () => 'DoU 창의 주소를 확인했어요',
                logs_tail: () => 'DoU 기록을 읽었어요',
                mini_app_open: () => '미니앱을 열었어요',
                mini_app_list: () => '열린 미니앱을 봤어요',
                mini_app_close: () => '미니앱을 닫았어요',
            },
        },
        en: {
            language: 'Language',
            languages: { auto: 'System', ko: '한국어', en: 'English' },
            tabConnection: 'Connection',
            tabPermissions: 'Permissions',
            tabActivity: 'Activity',
            openMain: 'Open DoU',
            signInTitle: 'Sign in with your DoU account',
            signInLead: 'Once signed in, Claude can read your rooms and post when you allow it.',
            signInStart: 'Sign in',
            signInAgain: 'Sign in with another account',
            requesting: 'Getting a code…',
            applying: 'Approved. Signing in…',
            waitingTitle: 'Scan the QR or approve the code on your phone',
            waitingLead:
                'The DoU app on your phone shows a sign-in request. Check that the code matches, then approve.',
            scanQr: 'Scan with the phone camera',
            or: 'or',
            remaining: s => `Waiting for approval · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`,
            openApprove: 'Approve in the DoU window',
            cancel: 'Cancel',
            pairFailed: 'Sign-in did not finish.',
            noServer:
                'This DoU build has no server address. Install a build that has one, or for development put a dou.env in the profile folder.',
            account: 'DoU account',
            accountHelp: 'The DoU server this computer is on. Sign in again to change it.',
            running: 'DoU is on',
            starting: 'Starting DoU…',
            stopped: 'DoU is off',
            signedOut: 'DoU is on · not signed in',
            failed: m => `DoU stopped: ${m}`,
            claude: 'Connect Claude',
            claudeCode: 'Claude Code',
            claudeDesktop: 'Claude Desktop',
            codeHelp: 'Adds DoU to Claude Code on this computer. Claude reads rooms and posts after asking.',
            desktopHelp: 'Adds DoU to Claude Desktop. Restart Claude Desktop afterwards.',
            registered: 'Connected',
            notRegistered: 'Installed',
            notInstalled: 'Not on this computer',
            different: 'Another DoU is connected',
            unknown: 'Could not check',
            connect: 'Connect',
            disconnect: 'Disconnect',
            copyCommand: 'Copy command',
            copied: 'Copied.',
            engineDown: 'Shown once DoU is on.',
            accessTitle: 'What Claude may do',
            accessHelp: 'Off hides DoU from Claude. Giving more access asks you to confirm.',
            access: {
                off: 'Off — sees nothing',
                read: 'Read only — rooms and messages',
                write: 'Read and post — posts in the rooms you pick',
                full: 'Everything — also mini apps and window tools',
            },
            readRooms: 'Rooms Claude may read',
            readRoomsHelp: 'Claude can read these rooms. Reading never posts.',
            everyRoom: 'Every room, including new ones',
            pickedRooms: 'Only the rooms I pick',
            writeRooms: 'Rooms Claude may post in',
            writeRoomsHelp: 'Claude posts only in these rooms, and still asks in the chat every time.',
            noRooms: 'No rooms.',
            roomsNeedEngine: 'Sign in and allow reading to see your rooms.',
            speed: 'Posting limit',
            speedHelp: 'Keeps Claude from posting too often.',
            perMinute: 'per minute',
            perHour: 'per hour',
            times: '',
            save: 'Save',
            revert: 'Revert',
            saved: 'Saved.',
            filters: { all: 'All', read: 'Read', post: 'Posted', screen: 'Window', other: 'Other' },
            badges: { read: 'Read', post: 'Posted', screen: 'Window', other: 'Asked' },
            noActivity: 'Nothing yet. What Claude does in DoU shows up here, newest first.',
            activityNote: 'Cleared when DoU restarts. Message text is not kept.',
            blocked: code =>
                'blocked · ' +
                ({
                    not_allowed: 'that room is not allowed',
                    tier_read_only: 'only reading is allowed',
                    rate_limited: 'over the posting limit',
                    bad_params: 'the request was wrong',
                    shell_unavailable: 'the DoU window was closed',
                    shell_timeout: 'the DoU window did not answer',
                }[code] || code),
            aRoom: 'a room',
            say: {
                rooms_list: () => 'Listed the rooms',
                clouds_list: () => 'Listed the servers',
                messages_read: r => `Read messages in ${r}`,
                thread_read: r => `Read a thread in ${r}`,
                messages_search: () => 'Searched messages',
                room_members: r => `Looked at the members of ${r}`,
                unread_digest: () => 'Checked what is unread',
                events_list: () => 'Checked for news',
                events_wait: () => 'Waited for news',
                message_send: r => `Posted in ${r}`,
                thread_reply: r => `Replied in a thread in ${r}`,
                mention_send: r => `Sent a mention in ${r}`,
                reaction_set: r => `Reacted in ${r}`,
                settings_get: () => 'Checked what it may do',
                settings_update: () => 'Asked to change what it may do',
                screenshot: () => 'Captured the DoU window',
                app_reload: () => 'Reloaded the DoU window',
                app_source: () => 'Checked the DoU window address',
                logs_tail: () => 'Read the DoU logs',
                mini_app_open: () => 'Opened a mini app',
                mini_app_list: () => 'Listed open mini apps',
                mini_app_close: () => 'Closed a mini app',
            },
        },
    };
    const systemLang = (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en';
    let lang = systemLang;
    let t = TEXT[lang];

    const el = (tag, props = {}, ...children) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(props)) {
            if (key === 'class') node.className = value;
            else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
            else if (value === true) node.setAttribute(key, '');
            else if (value !== false && value != null) node.setAttribute(key, String(value));
        }
        for (const child of children.flat()) if (child != null) node.append(child);
        return node;
    };

    let noticeTimer = 0;
    const notice = (message, isError = false) => {
        const box = $('notice');
        box.textContent = message;
        box.className = 'show' + (isError ? ' error' : '');
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => (box.className = ''), 6000);
    };
    const fail = error => notice(String(error), true);

    const badge = (text, kind) => el('span', { class: 'badge ' + (kind || '') }, text);
    const button = (label, onclick, primary = false, disabled = false) =>
        el('button', { class: 'action' + (primary ? ' primary' : ''), type: 'button', onclick, disabled }, label);
    const help = text => el('button', { type: 'button', class: 'help', 'aria-label': text, 'data-tip': text }, 'i');
    const heading = (text, helpText) => el('h2', {}, text, helpText ? help(helpText) : null);

    const tip = $('tip');
    let tipAnchor = null;
    const placeTip = () => {
        if (!tipAnchor) return;
        const margin = 8;
        const box = tipAnchor.getBoundingClientRect();
        const width = tip.offsetWidth;
        const height = tip.offsetHeight;
        const left = Math.max(margin, Math.min(box.left + box.width / 2 - width / 2, innerWidth - width - margin));
        const below = box.bottom + 6 + height <= innerHeight - margin;
        const top = below ? box.bottom + 6 : Math.max(margin, box.top - 6 - height);
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
        tip.dataset.side = below ? 'below' : 'above';
    };
    const showTip = anchor => {
        tipAnchor = anchor;
        tip.textContent = anchor.dataset.tip;
        tip.hidden = false;
        anchor.setAttribute('aria-describedby', 'tip');
        placeTip();
    };
    const hideTip = () => {
        tipAnchor?.removeAttribute('aria-describedby');
        tipAnchor = null;
        tip.hidden = true;
    };
    const tipTarget = node => (node instanceof Element ? node.closest('[data-tip]') : null);
    document.addEventListener('mouseover', event => {
        const anchor = tipTarget(event.target);
        if (anchor && anchor !== tipAnchor) showTip(anchor);
    });
    document.addEventListener('mouseout', event => {
        const anchor = tipTarget(event.target);
        if (anchor && anchor === tipAnchor && tipTarget(event.relatedTarget) !== anchor) {
            if (document.activeElement !== anchor) hideTip();
        }
    });
    document.addEventListener('focusin', event => {
        const anchor = tipTarget(event.target);
        if (anchor) showTip(anchor);
        else if (tipAnchor) hideTip();
    });
    document.addEventListener('focusout', event => {
        if (tipTarget(event.target) === tipAnchor) hideTip();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && tipAnchor) hideTip();
    });
    addEventListener('scroll', placeTip, true);
    addEventListener('resize', placeTip);

    const swap = (panel, nodes) => {
        const next = el('div', {}, nodes);
        if (next.innerHTML !== panel.innerHTML) panel.replaceChildren(...next.childNodes);
        if (tipAnchor && !tipAnchor.isConnected) hideTip();
    };

    const tabs = ['connection', 'permissions', 'activity'];
    let current = 'connection';
    let editing = false;

    const applyLanguage = (choice, resolved) => {
        lang = TEXT[resolved] ? resolved : systemLang;
        t = TEXT[lang];
        document.documentElement.lang = lang;
        $('tab-connection').textContent = t.tabConnection;
        $('tab-permissions').textContent = t.tabPermissions;
        $('tab-activity').textContent = t.tabActivity;
        $('open-main').textContent = t.openMain;
        $('language-label').textContent = t.language;
        const select = $('language');
        select.replaceChildren(
            ...['auto', 'ko', 'en'].map(value =>
                el('option', { value, selected: value === choice }, t.languages[value])
            )
        );
        editing = false;
    };

    const show = name => {
        current = name;
        for (const tab of tabs) {
            $('tab-' + tab).setAttribute('aria-selected', String(tab === name));
            $('panel-' + tab).hidden = tab !== name;
        }
        render();
    };
    for (const tab of tabs) $('tab-' + tab).addEventListener('click', () => show(tab));
    $('open-main').addEventListener('click', () => invoke('agent_open_main').catch(fail));
    $('language').addEventListener('change', event =>
        invoke('agent_set_language', { choice: event.target.value })
            .then(({ choice, lang: resolved }) => {
                applyLanguage(choice, resolved);
                render();
            })
            .catch(fail)
    );

    let roomsCache = [];
    const loadRooms = async state => {
        if (state.engine.kind !== 'running') return [];
        roomsCache = await invoke('agent_rooms').catch(() => roomsCache);
        return roomsCache;
    };
    const roomTitle = id => roomsCache.find(room => room.id === id)?.title || t.aRoom;

    const qrNode = svg => {
        const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
        if (parsed.nodeName !== 'svg') return null;
        parsed.setAttribute('role', 'img');
        parsed.setAttribute('aria-label', t.scanQr);
        return el('div', { class: 'qr' }, document.importNode(parsed, true));
    };
    const spacedCode = code => (code.length === 8 ? code.slice(0, 4) + ' ' + code.slice(4) : code);

    const signInCard = (state, signedIn, bare = false) => {
        const pairing = state.pairing;
        const card = el('div', { class: bare ? 'again' : 'card signin' });
        if (pairing.kind === 'waiting') {
            const left = Math.max(0, Math.round(((pairing.expiredAt || 0) - Date.now()) / 1000));
            card.append(
                el('h2', {}, t.waitingTitle),
                el('p', { class: 'muted' }, t.waitingLead),
                el(
                    'div',
                    { class: 'pair' },
                    pairing.qr
                        ? el('div', { class: 'scan' }, qrNode(pairing.qr), el('p', { class: 'muted' }, t.scanQr))
                        : null,
                    pairing.qr ? el('span', { class: 'or' }, t.or) : null,
                    el('div', { class: 'code', 'aria-label': pairing.code }, spacedCode(pairing.code))
                ),
                pairing.expiredAt ? el('p', { class: 'muted countdown' }, t.remaining(left)) : null,
                el(
                    'div',
                    { class: 'row center' },
                    button(t.openApprove, () => invoke('agent_open_approve_page').catch(fail)),
                    button(t.cancel, () => invoke('agent_pair_cancel').catch(fail).then(render))
                )
            );
            return card;
        }
        if (pairing.kind === 'starting' || pairing.kind === 'applying') {
            card.append(
                el(
                    'p',
                    { class: 'busy' },
                    el('span', { class: 'spinner', 'aria-hidden': 'true' }),
                    ' ',
                    pairing.kind === 'starting' ? t.requesting : t.applying
                )
            );
            return card;
        }
        if (!signedIn) card.append(el('h2', {}, t.signInTitle), el('p', { class: 'muted' }, t.signInLead));
        if (pairing.kind === 'failed') {
            const why = pairing.reason === 'no_server' ? t.noServer : pairing.message || '';
            card.append(el('p', {}, badge(t.pairFailed, 'bad'), ' ' + why));
        }
        card.append(
            el(
                'div',
                { class: bare ? 'row' : 'row center' },
                button(
                    signedIn ? t.signInAgain : t.signInStart,
                    () => invoke('agent_pair_start').catch(fail).then(render),
                    !signedIn,
                    !state.connected
                )
            )
        );
        return card;
    };

    const engineLine = (engine, connected) => {
        if (connected && engine.kind === 'stopped') return badge(t.signedOut, 'warn');
        switch (engine.kind) {
            case 'running':
                return badge(t.running, 'ok');
            case 'starting':
                return badge(t.starting, 'warn');
            case 'failed':
                return badge(t.failed(engine.message), 'bad');
            default:
                return badge(t.stopped, 'bad');
        }
    };

    const statusText = kind =>
        ({
            registered: t.registered,
            'not-registered': t.notRegistered,
            'not-installed': t.notInstalled,
            different: t.different,
        })[kind] || t.unknown;

    const place = state => String(state.engine.cloudName ?? state.cloud ?? '');

    const clientRow = (name, helpText, target, status, extra) => {
        const act = command => () =>
            invoke(command, { target })
                .then(message => {
                    notice(message);
                    render();
                })
                .catch(fail);
        const kind = status.kind;
        return el(
            'div',
            { class: 'card client' },
            el(
                'div',
                { class: 'grow' },
                el('div', { class: 'name' }, el('strong', {}, name), help(helpText)),
                badge(statusText(kind), { registered: 'ok', different: 'warn', unknown: 'warn' }[kind] || '')
            ),
            kind === 'not-registered' ? button(t.connect, act('agent_connect'), true) : null,
            kind === 'registered' || kind === 'different' ? button(t.disconnect, act('agent_disconnect')) : null,
            extra
        );
    };

    const renderConnection = async () => {
        const panel = $('panel-connection');
        const state = await invoke('agent_state');
        const nodes = [];
        if (!state.signedIn || state.pairing.kind !== 'idle') nodes.push(signInCard(state, state.signedIn));
        if (state.signedIn) {
            nodes.push(
                heading(t.account, t.accountHelp),
                el(
                    'div',
                    { class: 'card account' },
                    el(
                        'div',
                        { class: 'who' },
                        el(
                            'p',
                            {},
                            el('strong', {}, String(state.engine.me ?? '')),
                            place(state) ? el('span', { class: 'muted' }, ' · ' + place(state)) : null
                        ),
                        engineLine(state.engine, state.connected)
                    ),
                    state.pairing.kind === 'idle' ? signInCard(state, true, true) : null
                )
            );
        } else {
            nodes.push(el('div', { class: 'row engine' }, engineLine(state.engine, state.connected)));
        }
        nodes.push(heading(t.claude));
        if (!state.connected) {
            nodes.push(el('p', { class: 'muted empty' }, t.engineDown));
        } else {
            const info = await invoke('agent_connectors');
            const copy =
                info.code.status.kind === 'not-installed'
                    ? button(t.copyCommand, () =>
                          navigator.clipboard
                              .writeText(info.code.command)
                              .then(() => notice(t.copied))
                              .catch(fail)
                      )
                    : null;
            nodes.push(
                clientRow(t.claudeCode, t.codeHelp, 'code', info.code.status, copy),
                clientRow(t.claudeDesktop, t.desktopHelp, 'desktop', info.desktop.status, null)
            );
        }
        swap(panel, nodes);
    };

    const roomChecks = (rooms, chosen, name, disabled) => {
        const box = el('div', { class: 'rooms' });
        const known = new Set(rooms.map(room => room.id));
        const rows = [...rooms, ...chosen.filter(id => id !== '*' && !known.has(id)).map(id => ({ id, title: id }))];
        for (const room of rows) {
            box.append(
                el(
                    'label',
                    { class: 'option' },
                    el('input', {
                        type: 'checkbox',
                        name,
                        value: room.id,
                        checked: chosen.includes('*') || chosen.includes(room.id),
                        disabled,
                    }),
                    ' ' + (room.title || room.id)
                )
            );
        }
        if (rows.length === 0) box.append(el('p', { class: 'muted' }, rooms.length ? t.noRooms : t.roomsNeedEngine));
        return box;
    };

    const checked = (panel, name) => [...panel.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);

    const renderPermissions = async () => {
        const panel = $('panel-permissions');
        if (editing) return;
        const state = await invoke('agent_state');
        if (!state.connected) {
            swap(panel, [el('p', { class: 'muted empty' }, t.engineDown)]);
            return;
        }
        const [settings, rooms] = await Promise.all([invoke('agent_settings_get'), loadRooms(state)]);
        editing = true;
        const allow = settings.allowRooms || [];
        const write = settings.writeRooms || [];

        const access = el('div', { class: 'card choices' });
        for (const tier of ['off', 'read', 'write', 'full']) {
            access.append(
                el(
                    'label',
                    { class: 'option' },
                    el('input', { type: 'radio', name: 'access', value: tier, checked: settings.tier === tier }),
                    ' ' + t.access[tier]
                )
            );
        }

        const everyRead = el('input', {
            type: 'radio',
            name: 'read-scope',
            value: 'every',
            checked: allow.includes('*'),
        });
        const pickedRead = el('input', {
            type: 'radio',
            name: 'read-scope',
            value: 'picked',
            checked: !allow.includes('*'),
        });
        const readBox = roomChecks(rooms, allow, 'read-room', allow.includes('*'));
        const syncRead = () => {
            for (const input of readBox.querySelectorAll('input')) input.disabled = everyRead.checked;
        };
        everyRead.addEventListener('change', syncRead);
        pickedRead.addEventListener('change', syncRead);

        const everyWrite = el('input', { type: 'checkbox', name: 'write-every', checked: write.includes('*') });
        const writeBox = roomChecks(rooms, write, 'write-room', write.includes('*'));
        everyWrite.addEventListener('change', () => {
            for (const input of writeBox.querySelectorAll('input')) input.disabled = everyWrite.checked;
        });
        const writeSection = el(
            'div',
            {},
            heading(t.writeRooms, t.writeRoomsHelp),
            el(
                'div',
                { class: 'card choices' },
                el('label', { class: 'option' }, everyWrite, ' ' + t.everyRoom),
                writeBox
            )
        );
        const syncWrite = () => {
            const tier = panel.querySelector('input[name="access"]:checked')?.value;
            writeSection.hidden = tier !== 'write' && tier !== 'full';
        };
        access.addEventListener('change', syncWrite);

        const limit = settings.rateLimit || {};
        const perMinute = el('input', {
            type: 'number',
            min: 1,
            max: 600,
            value: limit.perMinute,
            'aria-label': t.perMinute,
        });
        const perHour = el('input', {
            type: 'number',
            min: 1,
            max: 10000,
            value: limit.perHour,
            'aria-label': t.perHour,
        });

        const save = () => {
            const tier = panel.querySelector('input[name="access"]:checked')?.value ?? 'off';
            const allowRooms = everyRead.checked ? ['*'] : checked(panel, 'read-room');
            const writeRooms = everyWrite.checked ? ['*'] : checked(panel, 'write-room');
            invoke('agent_settings_set', {
                settings: {
                    tier,
                    allowRooms,
                    writeRooms,
                    rateLimit: { perMinute: Number(perMinute.value), perHour: Number(perHour.value) },
                },
            })
                .then(() => {
                    notice(t.saved);
                    editing = false;
                    render();
                })
                .catch(fail);
        };

        panel.replaceChildren(
            heading(t.accessTitle, t.accessHelp),
            access,
            heading(t.readRooms, t.readRoomsHelp),
            el(
                'div',
                { class: 'card choices' },
                el('label', { class: 'option' }, everyRead, ' ' + t.everyRoom),
                el('label', { class: 'option' }, pickedRead, ' ' + t.pickedRooms),
                readBox
            ),
            writeSection,
            heading(t.speed, t.speedHelp),
            el(
                'div',
                { class: 'card row limits' },
                el('span', {}, t.perMinute),
                perMinute,
                el('span', {}, t.times),
                el('span', { class: 'gap' }, t.perHour),
                perHour,
                el('span', {}, t.times)
            ),
            el(
                'div',
                { class: 'row actions' },
                button(t.revert, () => {
                    editing = false;
                    render();
                }),
                button(t.save, save, true)
            )
        );
        syncWrite();
    };

    let filter = 'all';
    const time = at => new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const sentence = entry => {
        const say = t.say[entry.tool];
        return say ? say(entry.room ? `‘${roomTitle(entry.room)}’` : t.aRoom) : entry.tool;
    };
    const renderActivity = async () => {
        const panel = $('panel-activity');
        const state = await invoke('agent_state');
        if (!state.connected) {
            swap(panel, [el('p', { class: 'muted empty' }, t.engineDown)]);
            return;
        }
        const [entries] = await Promise.all([invoke('agent_activity'), roomsCache.length ? null : loadRooms(state)]);
        const filters = el('div', { class: 'filters segmented', role: 'group' });
        for (const key of ['all', 'read', 'post', 'screen', 'other']) {
            filters.append(
                el(
                    'button',
                    {
                        class: 'action',
                        type: 'button',
                        'aria-pressed': String(filter === key),
                        onclick: () => {
                            filter = key;
                            render();
                        },
                    },
                    t.filters[key]
                )
            );
        }
        const shown = entries.filter(entry => filter === 'all' || entry.kind === filter);
        const list = el('ul', { class: 'activity' });
        for (const entry of shown) {
            list.append(
                el(
                    'li',
                    {},
                    el('time', { datetime: new Date(entry.at).toISOString() }, time(entry.at)),
                    badge(t.badges[entry.kind] || t.badges.other, entry.ok ? 'kind-' + (entry.kind || 'other') : 'bad'),
                    el(
                        'span',
                        { class: 'what' },
                        sentence(entry),
                        entry.ok ? '' : el('span', { class: 'blocked' }, ' · ' + t.blocked(entry.error || ''))
                    )
                )
            );
        }
        swap(panel, [
            filters,
            shown.length ? el('div', { class: 'card list' }, list) : el('p', { class: 'muted empty' }, t.noActivity),
            el('p', { class: 'muted note' }, t.activityNote),
        ]);
    };

    const render = () => {
        const run =
            current === 'connection'
                ? renderConnection
                : current === 'permissions'
                  ? renderPermissions
                  : renderActivity;
        return run().catch(fail);
    };

    const internals = window.__TAURI_INTERNALS__;
    const listen = (event, handler) =>
        invoke('plugin:event|listen', {
            event,
            target: { kind: 'Any' },
            handler: internals.transformCallback(handler),
        });

    invoke('agent_language')
        .then(({ choice, lang: resolved }) => applyLanguage(choice, resolved))
        .catch(() => applyLanguage('auto', systemLang))
        .then(() => show('connection'));
    listen('agent-state', () => {
        if (current === 'connection') render();
    }).catch(fail);
    setInterval(() => {
        if (document.hidden) return;
        if (current === 'activity' || current === 'connection') render();
    }, 3000);
})();
