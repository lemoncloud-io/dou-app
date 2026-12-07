(() => {
    const A = window.douAgent;
    if (!A) return;
    const { invoke, el } = A;
    const $ = id => document.getElementById(id);

    const TEXT = {
        ko: {
            title: '무엇을 도와드릴까요?',
            lead: '허락한 방을 읽고 정리하고, 답장 초안을 써요. 보내기는 내가 눌러요.',
            inputLabel: 'Agent에게 요청',
            placeholderHome: 'Agent에게 요청하세요 — 예: 개발 방 어제 대화에서 내 할 일만',
            placeholderThread: '이어서 요청하기 — 예: 더 짧게 써 줘',
            send: '요청 보내기',
            sendTip: '요청 보내기 (Enter) · 줄바꿈은 Shift+Enter',
            keys: 'Enter 보내기 · Shift+Enter 줄바꿈',
            room: '# 방',
            roomTip: '어느 방을 볼지 골라요. 안 고르면 Agent가 읽을 수 있는 방에서 찾아요.',
            roomPicked: name => `# ${name}`,
            roomPickedTip: '이 방을 봐요. 누르면 다른 방을 고를 수 있어요.',
            anyRoom: '방 안 고름',
            pickRoom: '볼 방 고르기',
            noRoomsToPick: '고를 방이 없어요. 권한 탭에서 Agent가 읽을 방을 정하세요.',
            kinds: { summary: '요약', reply_draft: '답장 초안', free: '자유 요청' },
            kindTips: {
                summary: '유형: 요약 — 고른 글을 짧게 정리해요.',
                reply_draft: '유형: 답장 초안 — Agent가 답장을 써요. 올리기는 내가 [보내기]를 눌러야 해요.',
            },
            examples: [
                ['list', '안 읽은 것 요약하고 답할 것만 골라 줘'],
                ['check', '오늘 대화에서 내가 할 일만 뽑아 줘'],
                ['search', '지난주 배포 일정 얘기 찾아 줘'],
                ['pen', '개발 방에 보낼 배포 공지 초안 써 줘'],
            ],
            exampleTip: '누르면 입력창에 채워요. 고친 뒤 보내세요.',
            unread: n => `안 읽은 것 ${n}`,
            unreadNone: '안 읽은 것이 없어요',
            unreadTip: '나를 부른 글, DM, 내 스레드의 새 글이에요. 목록은 Agent를 부르지 않고 바로 가져와요.',
            show: '보기',
            hide: '접기',
            unreadKinds: { mention: '멘션', dm: 'DM', thread: '스레드' },
            unreadKindTips: {
                mention: '멘션 — 누가 나를 @로 불렀어요',
                dm: 'DM — 나에게 온 1:1 메시지예요',
                thread: '스레드 — 내 스레드에 새 답글이 달렸어요',
            },
            summarize: '요약',
            summarizeTip: '이 글을 Agent가 짧게 정리해요',
            draftReply: '답장 초안',
            draftReplyTip: '이 글에 보낼 답장을 Agent가 써요. 보내기 전에 고칠 수 있어요.',
            askSummary: (room, from) => `‘${room}’에서 ${from} 님 글을 요약해 줘`,
            askDraft: (room, from) => `‘${room}’에서 ${from} 님 글에 답장 초안 써 줘`,
            someone: '누군가',
            aRoom: '방',
            reading: '읽는 중…',
            readingTip: 'Agent가 허락한 방을 읽고 있어요. 글은 올리지 않아요.',
            stop: '멈추기',
            stopTip: 'Agent를 멈춰요 (Esc). 지금까지 쓴 답은 남아요.',
            stopped: '멈췄어요. 이어서 다시 요청할 수 있어요.',
            failed: '끝까지 하지 못했어요. 다시 요청해 보세요.',
            emptyAnswer: '답이 비어 있어요. 요청을 조금 바꿔 다시 보내 보세요.',
            meta: time => `${time} · 읽기만 했어요`,
            metaTip: 'Agent는 방을 읽기만 해요. 글은 내가 [보내기]를 눌러야 올라가요.',
            newRequest: '새 요청',
            newRequestTip: '이 대화를 접고 처음 화면으로 가요.',
            agent: 'Agent',
            me: '나',
            draftHead: (room, thread) => `초안 · # ${room}${thread ? ' › 스레드' : ''}`,
            draftHeadTip: '이 방에 올라갈 글이에요. 내가 [보내기]를 누르기 전에는 아무것도 올라가지 않아요.',
            draftLabel: '보낼 글',
            edit: '고치기',
            editTip: '초안을 직접 고쳐요.',
            rewrite: '다시 쓰기',
            rewriteTip: 'Agent가 초안을 새로 써요.',
            rewritePrompt: '초안을 다시 써 줘',
            discard: '버리기',
            discardTip: '이 초안을 버려요. 아무것도 올라가지 않아요.',
            sendDraft: '보내기',
            sendDraftTip: room => `‘${room}’에 이 글을 내 이름으로 올려요.`,
            sending: '보내는 중…',
            sent: room => `‘${room}’에 보냈어요.`,
            openMain: 'DoU 창에서 보기',
            discarded: '버린 초안이에요. 올라가지 않았어요.',
            toTab: { connection: '연결 탭에서 설정', permissions: '권한 탭 열기', signIn: '연결 탭에서 로그인' },
            banner: {
                signedOut: ['DoU에 로그인하면 쓸 수 있어요', '연결 탭에서 DoU 계정으로 로그인하세요.'],
                engineOff: ['DoU가 꺼져 있어요', '잠시 뒤 다시 켜져요. 계속 꺼져 있으면 앱을 다시 실행하세요.'],
                noAgent: [
                    'Agent가 아직 없어요',
                    'Claude Code를 연결하세요. 연결하면 Agent가 방을 읽고 정리해 줘요. 안 읽은 것은 지금도 볼 수 있어요.',
                ],
                update: [
                    'dou를 업데이트하세요',
                    '이 컴퓨터의 dou가 앱보다 오래돼서 요청 탭을 쓸 수 없어요. dou와 DoU 앱을 최신으로 바꾼 뒤 다시 여세요.',
                ],
            },
            errors: {
                not_allowed: '올릴 수 없는 방이에요. 권한 탭에서 이 방에 올리기를 켜세요.',
                tier_read_only: '지금은 읽기만 허락돼 있어요. 권한 탭에서 ‘올리기까지’를 켜세요.',
                agent_unavailable: 'Agent를 부를 수 없어요. 연결 탭에서 Claude Code를 연결하고 로그인하세요.',
                busy: 'Agent가 다른 요청을 하는 중이에요. 끝나거나 [멈추기]를 누른 뒤 다시 보내세요.',
                rate_limited: '너무 자주 보냈어요. 1분 뒤 다시 보내세요.',
                update_needed: 'dou를 업데이트하세요. 지금 dou에는 이 기능이 없어요.',
                empty: '내용이 비어 있어요. 글을 쓰고 보내세요.',
                too_long: '글이 너무 길어요. 8,000자 아래로 줄이세요.',
                no_room: '보낼 방을 모르겠어요. 방을 고른 뒤 다시 요청하세요.',
                tier_off: 'Agent가 아직 아무 방도 읽을 수 없어요. 권한 탭에서 읽을 방을 정하세요.',
                session_changed: 'DoU 계정이 바뀌었어요. 안 읽은 것을 다시 불러온 뒤 새로 요청하세요.',
                bad_params: '요청이 잘못됐어요. 내용을 고쳐 다시 해 보세요.',
                engine_off: 'DoU가 꺼져 있어요. 잠시 뒤 다시 해 보세요.',
                timeout: 'Agent가 5분 안에 끝내지 못했어요. 요청을 좁혀 다시 해 보세요.',
                claude_failed: m => `Agent가 중간에 멈췄어요. 다시 해 보세요. (${m})`,
                run_lost: 'DoU가 다시 켜져서 요청을 잃었어요. 다시 요청하세요.',
                other: m => `하지 못했어요. 다시 해 보세요. (${m})`,
            },
        },
        en: {
            title: 'What can I help with?',
            lead: 'The Agent reads the rooms you allowed, sums them up and drafts replies. You press Send.',
            inputLabel: 'Ask the Agent',
            placeholderHome: 'Ask the Agent anything — e.g. only my to-dos from yesterday in Dev',
            placeholderThread: 'Ask a follow-up — e.g. make it shorter',
            send: 'Send request',
            sendTip: 'Send the request (Enter) · Shift+Enter for a new line',
            keys: 'Enter to send · Shift+Enter for a new line',
            room: '# Room',
            roomTip: 'Pick the room to look at. Without one the Agent looks in the rooms it may read.',
            roomPicked: name => `# ${name}`,
            roomPickedTip: 'The Agent looks at this room. Press to pick another.',
            anyRoom: 'No room',
            pickRoom: 'Pick a room',
            noRoomsToPick: 'No rooms to pick. Choose the rooms the Agent may read in Permissions.',
            kinds: { summary: 'Summary', reply_draft: 'Reply draft', free: 'Free request' },
            kindTips: {
                summary: 'Type: summary — sums up the message.',
                reply_draft: 'Type: reply draft — the Agent writes a reply; it is posted only when you press Send.',
            },
            examples: [
                ['list', 'Sum up what is unread and pick what needs an answer'],
                ['check', 'Only my to-dos from today'],
                ['search', 'Find the talk about last week’s release'],
                ['pen', 'Draft a release notice for Dev'],
            ],
            exampleTip: 'Fills the box. Edit it, then send.',
            unread: n => `${n} unread`,
            unreadNone: 'Nothing unread',
            unreadTip:
                'Mentions, direct messages and new replies in your threads. Listing them does not call the Agent.',
            show: 'Show',
            hide: 'Hide',
            unreadKinds: { mention: 'Mention', dm: 'DM', thread: 'Thread' },
            unreadKindTips: {
                mention: 'Mention — someone @-mentioned you',
                dm: 'DM — a direct message to you',
                thread: 'Thread — a new reply in your thread',
            },
            summarize: 'Summary',
            summarizeTip: 'The Agent sums up this message',
            draftReply: 'Reply draft',
            draftReplyTip: 'The Agent drafts a reply. You can edit it before sending.',
            askSummary: (room, from) => `Sum up ${from}’s message in ‘${room}’`,
            askDraft: (room, from) => `Draft a reply to ${from}’s message in ‘${room}’`,
            someone: 'someone',
            aRoom: 'a room',
            reading: 'Reading…',
            readingTip: 'The Agent is reading the rooms you allowed. It does not post.',
            stop: 'Stop',
            stopTip: 'Stop the Agent (Esc). What it wrote so far stays.',
            stopped: 'Stopped. You can ask again.',
            failed: 'It did not finish. Try asking again.',
            emptyAnswer: 'The answer was empty. Try asking a little differently.',
            meta: time => `${time} · read only`,
            metaTip: 'The Agent only reads rooms. A message is posted only when you press Send.',
            newRequest: 'New request',
            newRequestTip: 'Close this conversation and go back to the start.',
            agent: 'Agent',
            me: 'Me',
            draftHead: (room, thread) => `Draft · # ${room}${thread ? ' › thread' : ''}`,
            draftHeadTip: 'This will be posted in this room. Nothing is posted until you press Send.',
            draftLabel: 'Message to send',
            edit: 'Edit',
            editTip: 'Edit the draft yourself.',
            rewrite: 'Rewrite',
            rewriteTip: 'The Agent writes the draft again.',
            rewritePrompt: 'Write the draft again',
            discard: 'Discard',
            discardTip: 'Throw this draft away. Nothing is posted.',
            sendDraft: 'Send',
            sendDraftTip: room => `Posts this message in ‘${room}’ as you.`,
            sending: 'Sending…',
            sent: room => `Sent to ‘${room}’.`,
            openMain: 'See it in DoU',
            discarded: 'Draft discarded. Nothing was posted.',
            toTab: {
                connection: 'Set up in Connection',
                permissions: 'Open Permissions',
                signIn: 'Sign in in Connection',
            },
            banner: {
                signedOut: ['Sign in to DoU to use this', 'Sign in with your DoU account in Connection.'],
                engineOff: ['DoU is off', 'It restarts shortly. If it stays off, open the app again.'],
                noAgent: [
                    'No Agent yet',
                    'Connect Claude Code. Then the Agent can read and sum up your rooms. Unread messages show either way.',
                ],
                update: [
                    'Update dou',
                    'The dou on this computer is older than the app, so this tab cannot work. Update dou and the DoU app, then open it again.',
                ],
            },
            errors: {
                not_allowed: 'You cannot post in this room. Turn on posting for it in Permissions.',
                tier_read_only: 'Only reading is allowed now. Choose “Read and post” in Permissions.',
                agent_unavailable: 'The Agent cannot start. Connect Claude Code and sign in to it in Connection.',
                busy: 'The Agent is on another request. Wait for it or press Stop, then send again.',
                rate_limited: 'Too many in a minute. Send again in a minute.',
                update_needed: 'Update dou. The dou you have does not have this yet.',
                empty: 'It is empty. Write something, then send.',
                too_long: 'It is too long. Keep it under 8,000 characters.',
                no_room: 'There is no room to send to. Pick a room and ask again.',
                tier_off: 'The Agent cannot read any room yet. Choose the rooms it may read in Permissions.',
                session_changed: 'The DoU account changed. Load the unread list again, then ask again.',
                bad_params: 'The request was not valid. Change it and try again.',
                engine_off: 'DoU is off. Try again in a moment.',
                timeout: 'The Agent did not finish in 5 minutes. Ask for less and try again.',
                claude_failed: m => `The Agent stopped part way. Try again. (${m})`,
                run_lost: 'DoU restarted and lost the request. Ask again.',
                other: m => `That did not work. Try again. (${m})`,
            },
        },
    };
    const t = () => TEXT[A.lang()] || TEXT.en;

    const CODES = [
        'update_needed',
        'not_allowed',
        'tier_read_only',
        'agent_unavailable',
        'busy',
        'rate_limited',
        'empty',
        'too_long',
        'no_room',
        'tier_off',
        'session_changed',
        'bad_params',
        'timeout',
        'claude_failed',
    ];
    const errorCode = error => {
        const message = String(error ?? '');
        const head = message.split(':')[0].trim();
        if (CODES.includes(head)) return head;
        if (/unknown method/.test(message)) return 'update_needed';
        if (/^No request /.test(message)) return 'run_lost';
        if (/cannot reach the DoU|not running|dou start/i.test(message)) return 'engine_off';
        return CODES.find(code => message.includes(code + ':')) || 'other';
    };
    const errorAction = code =>
        ({
            not_allowed: 'permissions',
            tier_read_only: 'permissions',
            tier_off: 'permissions',
            agent_unavailable: 'connection',
        })[code];
    const errorText = error => {
        const code = errorCode(error);
        const text = t().errors[code];
        if (typeof text !== 'function') {
            return text;
        }
        const message = String(error ?? '');
        const detail = message.startsWith(code + ':') ? message.slice(code.length + 1).trim() : message;
        return text(detail.length > 300 ? detail.slice(0, 300) + '…' : detail || code);
    };

    const SVG = 'http://www.w3.org/2000/svg';
    const PATHS = {
        spark: [
            'M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z',
            'M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
        ],
        up: ['M12 19V5', 'M5 12l7-7 7 7'],
        list: ['M4 6h16', 'M4 12h10', 'M4 18h7'],
        check: ['M4 12l5 5L20 6'],
        search: ['M20 20l-4-4', 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z'],
        pen: ['M4 20h4L19 9l-4-4L4 16z'],
        stop: ['M8 8h8v8H8z'],
        close: ['M6 6l12 12', 'M18 6L6 18'],
        warn: ['M12 8v5', 'M12 16.5v.5', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
        chevron: ['M9 6l6 6-6 6'],
    };
    const icon = (name, size = 18) => {
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'icon');
        for (const d of PATHS[name]) {
            const path = document.createElementNS(SVG, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    };
    const tipped = (node, tip) => {
        node.dataset.tip = tip;
        return node;
    };
    const chip = (label, onclick, tip, extra = '') =>
        tipped(el('button', { type: 'button', class: 'chip ' + extra, onclick }, label), tip);
    const time = at =>
        new Date(at).toLocaleTimeString(A.lang(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    const S = {
        view: 'home',
        title: '',
        startedAt: 0,
        conversationId: null,
        messages: [],
        run: null,
        target: null,
        state: null,
        claudeCode: 'unknown',
        agentUnavailable: false,
        update: false,
        unread: null,
        unreadOpen: false,
        unreadAt: 0,
        rooms: [],
        roomNames: {},
        picking: false,
        builtFor: '',
    };
    let nextId = 1;

    const roomName = id => S.roomNames[id] || S.rooms.find(room => room.id === id)?.title || id || t().aRoom;

    const N = {};
    const build = () => {
        const T = t();
        N.input = el('textarea', {
            id: 'ask-input',
            rows: '3',
            'aria-label': T.inputLabel,
            placeholder: T.placeholderHome,
        });
        N.input.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                submit();
            } else if (event.key === 'Escape' && S.run) {
                event.preventDefault();
                stop();
            }
        });
        N.input.addEventListener('input', paintComposer);
        N.roomChip = chip(T.room, () => togglePicker(), T.roomTip, 'room');
        N.picker = el('div', { class: 'picker', role: 'listbox', 'aria-label': T.pickRoom, hidden: true });
        N.send = tipped(
            el('button', { type: 'button', class: 'send', 'aria-label': T.send, onclick: () => submit() }, icon('up')),
            T.sendTip
        );
        N.composer = el(
            'div',
            { class: 'card composer' },
            N.input,
            el('div', { class: 'composer-row' }, N.roomChip, el('span', { class: 'keys' }, T.keys), N.send),
            N.picker
        );

        N.banner = el('div', { class: 'ask-banner' });
        N.examples = el('div', { class: 'examples' });
        for (const [name, text] of T.examples) {
            N.examples.append(
                tipped(
                    el(
                        'button',
                        { type: 'button', class: 'example', onclick: () => fill(text) },
                        el('span', { class: 'example-icon' }, icon(name, 16)),
                        el('span', {}, text)
                    ),
                    T.exampleTip
                )
            );
        }
        N.unread = el('div', { class: 'unread' });
        N.home = el(
            'div',
            { class: 'ask-home' },
            el(
                'div',
                { class: 'ask-hero' },
                el('span', { class: 'ask-mark' }, icon('spark', 22)),
                el('h1', { class: 'page-title' }, T.title),
                el('p', { class: 'lead' }, T.lead)
            ),
            N.banner,
            (N.composerSlotHome = el('div', { class: 'slot' })),
            N.examples,
            N.unread
        );

        N.threadTitle = el('h1', { class: 'thread-title' });
        N.threadMeta = tipped(el('span', { class: 'thread-meta', tabindex: '0' }), T.metaTip);
        N.log = el('div', { class: 'log', 'aria-live': 'polite' });
        N.thread = el(
            'div',
            { class: 'ask-thread', hidden: true },
            el(
                'div',
                { class: 'thread-head' },
                N.threadTitle,
                N.threadMeta,
                tipped(el('button', { type: 'button', class: 'link', onclick: reset }, T.newRequest), T.newRequestTip)
            ),
            (N.threadBanner = el('div', { class: 'ask-banner' })),
            N.log,
            (N.composerSlotThread = el('div', { class: 'slot dock' }))
        );
        $('panel-ask').replaceChildren(N.home, N.thread);
        for (const message of S.messages) message.node = null;
        S.builtFor = A.lang();
    };

    const fill = text => {
        N.input.value = text;
        N.input.focus();
        N.input.setSelectionRange(text.length, text.length);
        paintComposer();
    };

    const togglePicker = (open = !S.picking) => {
        S.picking = open;
        paintPicker();
        if (open) N.picker.querySelector('button')?.focus();
    };
    const paintPicker = () => {
        const T = t();
        N.picker.hidden = !S.picking;
        N.roomChip.setAttribute('aria-expanded', String(S.picking));
        if (!S.picking) return;
        const pick = target => () => {
            S.target = target;
            togglePicker(false);
            paintComposer();
            N.input.focus();
        };
        const options = [el('button', { type: 'button', role: 'option', onclick: pick(null) }, T.anyRoom)];
        for (const room of S.rooms) {
            options.push(
                el(
                    'button',
                    {
                        type: 'button',
                        role: 'option',
                        'aria-selected': String(S.target?.roomId === room.id),
                        onclick: pick({ roomId: room.id }),
                    },
                    '# ' + (room.title || room.id)
                )
            );
        }
        if (!S.rooms.length) options.push(el('p', { class: 'muted' }, T.noRoomsToPick));
        N.picker.replaceChildren(...options);
    };
    N.closePicker = event => {
        if (S.picking && N.composer && !N.composer.contains(event.target)) togglePicker(false);
    };
    document.addEventListener('click', event => N.closePicker(event));
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && S.picking) togglePicker(false);
    });

    const blocked = () => !S.state?.connected || !S.state?.signedIn || S.update;

    const paintComposer = () => {
        const T = t();
        const busy = Boolean(S.run);
        N.input.placeholder = S.view === 'home' ? T.placeholderHome : T.placeholderThread;
        N.input.rows = S.view === 'home' ? 3 : 1;
        N.input.style.height = 'auto';
        if (N.input.isConnected && N.input.scrollHeight > N.input.clientHeight) {
            N.input.style.height = N.input.scrollHeight + 'px';
        }
        N.input.disabled = blocked();
        N.send.disabled = blocked() || busy || !N.input.value.trim();
        N.roomChip.disabled = blocked();
        for (const example of N.examples.children) example.disabled = blocked();
        N.roomChip.textContent = S.target?.roomId ? T.roomPicked(roomName(S.target.roomId)) : T.room;
        N.roomChip.dataset.tip = S.target?.roomId ? T.roomPickedTip : T.roomTip;
        N.roomChip.classList.toggle('on', Boolean(S.target?.roomId));
    };

    const banner = (kind, [title, what], action) =>
        el(
            'div',
            { class: 'status ' + kind, role: 'status' },
            icon('warn', 22),
            el('div', { class: 'grow' }, el('strong', {}, title), el('span', {}, what)),
            action
        );
    const goTo = (tab, label) => A.button(label, () => A.show(tab), true);
    const paintBanner = () => {
        const T = t();
        let node = null;
        if (S.state && !S.state.connected) {
            node = banner('bad', T.banner.engineOff);
        } else if (S.state && !S.state.signedIn) {
            node = banner('warn', T.banner.signedOut, goTo('connection', T.toTab.signIn));
        } else if (S.update) {
            node = banner('warn', T.banner.update);
        } else if (S.claudeCode === 'not-installed' || S.agentUnavailable) {
            node = banner('warn', T.banner.noAgent, goTo('connection', T.toTab.connection));
        }
        const target = S.view === 'home' ? N.banner : N.threadBanner;
        (S.view === 'home' ? N.threadBanner : N.banner).replaceChildren();
        target.replaceChildren(...(node ? [node] : []));
    };

    const unreadRow = item => {
        const T = t();
        const room = item.roomName || roomName(item.roomId);
        const from = item.from?.name || T.someone;
        const target = { roomId: item.roomId, threadId: item.threadId || undefined, messageId: item.id };
        const kind = T.unreadKinds[item.kind] ? item.kind : 'mention';
        return el(
            'li',
            {},
            tipped(
                el('span', { class: 'badge kind-' + kind, tabindex: '0' }, T.unreadKinds[kind]),
                T.unreadKindTips[kind]
            ),
            el(
                'div',
                { class: 'unread-text' },
                el(
                    'div',
                    { class: 'unread-where' },
                    el('strong', {}, item.kind === 'dm' ? room : '# ' + room),
                    el('span', {}, ' · ' + from),
                    item.at ? el('time', {}, time(item.at)) : null
                ),
                el('p', { class: 'unread-body' }, item.text || '')
            ),
            el(
                'div',
                { class: 'unread-actions' },
                chip(T.summarize, () => ask(T.askSummary(room, from), 'summary', target), T.summarizeTip),
                chip(T.draftReply, () => ask(T.askDraft(room, from), 'reply_draft', target), T.draftReplyTip, 'accent')
            )
        );
    };

    const paintUnread = () => {
        const T = t();
        if (S.unreadError && S.state?.signedIn && !S.update) {
            N.unread.replaceChildren(errorLine(S.unreadError));
            setCount(0);
            return;
        }
        if (!S.unread || !S.state?.signedIn || S.update) {
            N.unread.replaceChildren();
            setCount(0);
            return;
        }
        const items = S.unread;
        setCount(items.length);
        const counts = {};
        for (const item of items) counts[item.kind] = (counts[item.kind] || 0) + 1;
        const breakdown = ['mention', 'dm', 'thread']
            .filter(kind => counts[kind])
            .map(kind => `${T.unreadKinds[kind]} ${counts[kind]}`)
            .join(' · ');
        const head = tipped(
            el(
                'button',
                {
                    type: 'button',
                    class: 'unread-head',
                    'aria-expanded': String(S.unreadOpen),
                    disabled: items.length === 0,
                    onclick: () => {
                        S.unreadOpen = !S.unreadOpen;
                        paintUnread();
                    },
                },
                el('span', { class: 'unread-dot' + (items.length ? '' : ' none') }),
                el('strong', {}, items.length ? T.unread(items.length) : T.unreadNone),
                el('span', { class: 'muted' }, breakdown),
                items.length
                    ? el('span', { class: 'unread-more' }, S.unreadOpen ? T.hide : T.show, icon('chevron', 14))
                    : null
            ),
            T.unreadTip
        );
        const list = S.unreadOpen && items.length ? el('ul', { class: 'unread-list' }, items.map(unreadRow)) : null;
        N.unread.replaceChildren(el('div', { class: 'card' }, head, list));
    };

    const setCount = n => {
        const box = $('tab-ask-count');
        box.textContent = String(n);
        box.hidden = n === 0;
    };

    const scrollDown = () => requestAnimationFrame(() => (document.querySelector('main').scrollTop = 1e9));
    const avatar = () => tipped(el('span', { class: 'agent-mark', tabindex: '-1' }, icon('spark', 16)), t().agent);

    const draftCard = message => {
        const T = t();
        const room = roomName(message.roomId);
        const box = el('textarea', { class: 'draft-text', rows: '3', 'aria-label': T.draftLabel });
        box.value = message.text;
        box.addEventListener('input', () => {
            message.text = box.value;
            sendButton.disabled = !box.value.trim() || message.state === 'sending';
        });
        box.addEventListener('keydown', event => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                sendDraft(message);
            }
        });
        const sendButton = tipped(
            A.button(T.sendDraft, () => sendDraft(message), true),
            T.sendDraftTip(room)
        );
        const done = message.state === 'sent' || message.state === 'discarded';
        box.readOnly = done || message.state === 'sending';
        const card = el(
            'div',
            { class: 'card draft ' + (message.state || 'open') },
            tipped(
                el('span', { class: 'draft-head', tabindex: '0' }, T.draftHead(room, message.threadId)),
                T.draftHeadTip
            ),
            done ? el('p', { class: 'draft-final' }, message.text) : box
        );
        if (message.state === 'sent') {
            card.append(
                el(
                    'div',
                    { class: 'draft-done ok' },
                    el('span', {}, T.sent(room)),
                    A.button(T.openMain, () => invoke('agent_open_main').catch(A.fail))
                )
            );
        } else if (message.state === 'discarded') {
            card.append(el('div', { class: 'draft-done' }, el('span', {}, T.discarded)));
        } else {
            const sending = message.state === 'sending';
            sendButton.disabled = sending || !message.text.trim();
            if (sending) sendButton.textContent = T.sending;
            card.append(
                el(
                    'div',
                    { class: 'draft-actions' },
                    tipped(
                        A.button(T.edit, () => {
                            box.focus();
                            box.setSelectionRange(box.value.length, box.value.length);
                        }),
                        T.editTip
                    ),
                    tipped(
                        A.button(
                            T.rewrite,
                            () =>
                                ask(T.rewritePrompt, 'reply_draft', {
                                    roomId: message.roomId,
                                    threadId: message.threadId || undefined,
                                }),
                            false,
                            Boolean(S.run) || sending
                        ),
                        T.rewriteTip
                    ),
                    tipped(
                        A.button(T.discard, () => {
                            message.state = 'discarded';
                            repaint(message);
                        }),
                        T.discardTip
                    ),
                    el('span', { class: 'grow' }),
                    sendButton
                )
            );
        }
        if (message.error) card.append(errorLine(message.error));
        return el('div', { class: 'turn agent' }, avatar(), card);
    };

    const errorLine = error => {
        const code = errorCode(error);
        const tab = errorAction(code);
        return el(
            'div',
            { class: 'ask-error', role: 'alert' },
            icon('warn', 16),
            el('span', {}, errorText(error)),
            tab ? A.button(t().toTab[tab], () => A.show(tab)) : null
        );
    };

    const messageNode = message => {
        const T = t();
        switch (message.role) {
            case 'me':
                return el(
                    'div',
                    { class: 'turn mine' },
                    el('div', { class: 'bubble', 'aria-label': T.me }, message.text),
                    T.kindTips[message.kind]
                        ? tipped(
                              el(
                                  'span',
                                  { class: 'kind-tag', tabindex: '0' },
                                  T.kinds[message.kind] + (message.roomId ? ' · # ' + roomName(message.roomId) : '')
                              ),
                              T.kindTips[message.kind]
                          )
                        : null
                );
            case 'agent':
                return el('div', { class: 'turn agent' }, avatar(), el('div', { class: 'answer' }, message.text));
            case 'draft':
                return draftCard(message);
            case 'note':
                return el(
                    'div',
                    { class: 'turn agent' },
                    avatar(),
                    el('div', { class: 'answer muted' }, T[message.key])
                );
            default:
                return el('div', { class: 'turn agent' }, avatar(), errorLine(message.error));
        }
    };
    const repaint = message => {
        const next = messageNode(message);
        if (message.node?.isConnected) message.node.replaceWith(next);
        else N.log.insertBefore(next, N.running?.isConnected ? N.running : null);
        message.node = next;
    };
    const add = message => {
        message.id = nextId++;
        S.messages.push(message);
        repaint(message);
        scrollDown();
        return message;
    };

    const paintRunning = () => {
        const T = t();
        N.running?.remove();
        N.running = null;
        if (!S.run) return;
        N.running = el(
            'div',
            { class: 'turn agent running' },
            avatar(),
            el(
                'div',
                { class: 'reading' },
                tipped(
                    el(
                        'span',
                        { class: 'busy', tabindex: '0' },
                        el('span', { class: 'spinner', 'aria-hidden': 'true' }),
                        T.reading
                    ),
                    T.readingTip
                ),
                tipped(
                    A.button([icon('stop', 14), ' ' + T.stop], () => stop()),
                    T.stopTip
                )
            )
        );
        N.log.append(N.running);
        scrollDown();
    };

    const paintThread = () => {
        N.home.hidden = S.view !== 'home';
        N.thread.hidden = S.view !== 'thread';
        const slot = S.view === 'home' ? N.composerSlotHome : N.composerSlotThread;
        if (N.composer.parentNode !== slot) slot.append(N.composer);
        if (S.view !== 'thread') return;
        N.threadTitle.textContent = S.title;
        N.threadMeta.textContent = t().meta(time(S.startedAt));
        for (const message of S.messages) if (!message.node?.isConnected) repaint(message);
        paintRunning();
    };

    const paint = () => {
        if (S.builtFor !== A.lang() || !N.composer?.isConnected) {
            build();
        }
        paintThread();
        paintBanner();
        paintUnread();
        paintComposer();
        paintPicker();
    };

    const submit = () => {
        const prompt = N.input.value.trim();
        if (!prompt || S.run || blocked()) return;
        N.input.value = '';
        ask(prompt, 'free', S.target);
    };

    const ask = async (prompt, kind, target) => {
        if (S.run || blocked()) return;
        if (S.view === 'home') {
            S.view = 'thread';
            S.title = prompt;
            S.startedAt = Date.now();
            S.conversationId = null;
            S.messages = [];
            N.log.replaceChildren();
        }
        if (target?.roomId) S.target = { roomId: target.roomId };
        add({ role: 'me', text: prompt, kind, roomId: target?.roomId });
        const pending = { pending: true, after: 0, said: false, stopAsked: false };
        S.run = pending;
        paint();
        try {
            const started = await invoke('agent_ask_start', {
                prompt,
                kind,
                target: target?.roomId ? target : null,
                conversationId: S.conversationId,
            });
            if (S.run !== pending) {
                invoke('agent_ask_cancel', { runId: started.runId }).catch(() => null);
                return;
            }
            S.conversationId = started.conversationId || S.conversationId;
            S.agentUnavailable = false;
            S.run = { runId: started.runId, after: 0, said: false, account: accountOf(S.state) };
            if (pending.stopAsked) stop();
            poll(S.run);
        } catch (error) {
            if (S.run !== pending) return;
            finish();
            if (errorCode(error) === 'agent_unavailable') S.agentUnavailable = true;
            add({ role: 'error', error });
            paint();
        }
    };

    const poll = async run => {
        if (S.run !== run) return;
        let state;
        try {
            state = await invoke('agent_ask_state', { runId: run.runId, after: run.after });
        } catch (error) {
            if (S.run !== run) return;
            finish();
            add({ role: 'error', error });
            return;
        }
        if (S.run !== run) return;
        for (const event of state.events || []) {
            if (typeof event.seq === 'number' && event.seq <= run.after) continue;
            if (typeof event.seq === 'number') run.after = event.seq;
            if (event.type === 'draft' && event.roomId && typeof event.text === 'string') {
                add({
                    role: 'draft',
                    roomId: event.roomId,
                    threadId: event.threadId || null,
                    text: event.text,
                    account: run.account,
                });
                run.said = true;
            } else if (event.type === 'error') {
                add({
                    role: 'error',
                    error: [event.code, event.text ?? event.message].filter(Boolean).join(': '),
                });
                run.said = true;
            } else if (typeof event.text === 'string' && event.text.trim()) {
                const last = S.messages[S.messages.length - 1];
                if (last?.role === 'agent' && last.run === run) {
                    last.text += '\n' + event.text;
                    repaint(last);
                } else add({ role: 'agent', text: event.text, run });
                run.said = true;
            }
        }
        if (state.status === 'running') {
            setTimeout(() => poll(run), 1000);
            return;
        }
        finish();
        if (state.status === 'cancelled') add({ role: 'note', key: 'stopped' });
        else if (state.status === 'failed' && !run.said) add({ role: 'note', key: 'failed' });
        else if (!run.said) add({ role: 'note', key: 'emptyAnswer' });
    };

    const finish = () => {
        S.run = null;
        paintRunning();
        paintComposer();
        for (const message of S.messages) if (message.role === 'draft' && !message.state) repaint(message);
        if (A.current() === 'ask') N.input.focus();
    };

    const stop = () => {
        const run = S.run;
        if (!run) return;
        if (!run.runId) {
            run.stopAsked = true;
            return;
        }
        invoke('agent_ask_cancel', { runId: run.runId }).catch(error => {
            if (S.run !== run) return;
            finish();
            add({ role: 'error', error });
        });
    };

    const sendDraft = async message => {
        if (message.state === 'sending' || message.state === 'sent' || !message.text.trim()) return;
        message.state = 'sending';
        message.error = null;
        repaint(message);
        try {
            const now = await invoke('agent_state');
            if (accountOf(now) !== message.account) throw 'session_changed: the account changed since the draft';
            await invoke('agent_send', { roomId: message.roomId, text: message.text, threadId: message.threadId });
            if (!S.messages.includes(message)) return;
            message.state = 'sent';
            A.notice(t().sent(roomName(message.roomId)));
            loadUnread(true);
        } catch (error) {
            if (!S.messages.includes(message)) return;
            message.state = null;
            message.error = error;
        }
        repaint(message);
    };

    const reset = () => {
        if (S.run?.runId) invoke('agent_ask_cancel', { runId: S.run.runId }).catch(() => null);
        S.run = null;
        S.view = 'home';
        S.messages = [];
        S.conversationId = null;
        N.log.replaceChildren();
        paint();
        loadUnread(true);
        N.input.focus();
    };

    const accountOf = state => `${state?.cloud ?? ''}|${state?.engine?.me ?? ''}`;

    const loadUnread = async force => {
        if (!S.state?.signedIn || !S.state.connected) {
            S.unread = null;
            return;
        }
        if (!force && S.unreadAt) return;
        S.unreadAt = Date.now();
        try {
            const items = await invoke('agent_unread');
            S.unread = Array.isArray(items) ? items : [];
            S.unreadError = null;
            S.update = false;
            for (const item of S.unread) if (item.roomId && item.roomName) S.roomNames[item.roomId] = item.roomName;
        } catch (error) {
            if (errorCode(error) === 'update_needed') S.update = true;
            S.unreadError = ['tier_off', 'rate_limited', 'session_changed'].includes(errorCode(error)) ? error : null;
            S.unread = null;
        }
        paintBanner();
        paintUnread();
        paintComposer();
    };

    const forgetAccount = () => {
        if (S.run?.runId) invoke('agent_ask_cancel', { runId: S.run.runId }).catch(() => null);
        S.run = null;
        S.view = 'home';
        S.messages = [];
        S.conversationId = null;
        S.target = null;
        S.rooms = [];
        S.roomNames = {};
        S.unread = null;
        S.unreadError = null;
        S.unreadAt = 0;
        S.agentUnavailable = false;
        S.update = false;
        N.log?.replaceChildren();
    };

    const render = async ({ unread = true } = {}) => {
        paint();
        const state = await invoke('agent_state');
        const account = accountOf(state);
        if (S.account && S.account !== account) forgetAccount();
        S.account = account;
        S.state = state;
        A.renderMe(state);
        paintBanner();
        paintComposer();
        if (!state.connected) return;
        const [connectors, rooms] = await Promise.all([
            invoke('agent_connectors').catch(() => null),
            state.signedIn && (unread || !S.rooms.length) ? invoke('agent_rooms').catch(() => []) : null,
            unread ? loadUnread(false) : null,
        ]);
        if (connectors) S.claudeCode = connectors.code?.status?.kind || 'unknown';
        if (rooms) S.rooms = rooms;
        paint();
    };

    window.douAsk = { render };
    setInterval(() => {
        if (document.hidden || A.current() !== 'ask' || S.run) return;
        render({ unread: false }).catch(() => null);
    }, 15000);
    document.getElementById('tab-ask').addEventListener('click', () => {
        S.unreadAt = 0;
    });
})();
