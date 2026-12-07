(() => {
    const A = window.douAgent;
    if (!A) return;
    const { invoke, el } = A;
    const $ = id => document.getElementById(id);

    const GROUPS = [
        ['read', ['summary', 'catch_up', 'todo', 'search']],
        ['write', ['reply_draft', 'new_draft', 'mention_ask', 'react']],
        ['settings', ['widen_read', 'widen_write']],
    ];
    const KIND_ICON = {
        summary: 'list',
        catch_up: 'clock',
        todo: 'check',
        search: 'search',
        reply_draft: 'reply',
        new_draft: 'pen',
        mention_ask: 'at',
        react: 'smile',
        widen_read: 'lock',
        widen_write: 'lock',
        free: 'spark',
    };
    const WIDEN = { widen_read: 'read', widen_write: 'write' };

    const TEXT = {
        ko: {
            title: '무엇을 도와드릴까요?',
            lead: '허락한 방을 읽고 정리하고, 답장 초안을 써요. 보내기는 내가 눌러요.',
            leadAt: where => `${where}에서 읽기 허용한 방을 봐요. 보내기는 내가 눌러요.`,
            inputLabel: 'Agent에게 요청',
            placeholderHome: 'Agent에게 무엇이든 요청하세요 — / 를 치면 할 수 있는 일',
            placeholderThread: '이어서 요청 — 예: 더 짧게 써 줘',
            send: '요청 보내기',
            sendTip: '요청 보내기 (Enter) · 줄바꿈은 Shift+Enter',
            keys: 'Enter 보내기 · Shift+Enter 줄바꿈',
            typeButton: '/ 유형',
            typeTip: '할 수 있는 일 고르기 (/)',
            roomButton: '# 방',
            roomTip: '방 붙이기 (#) — 읽기 허용한 방만 나와요. 안 붙이면 읽을 수 있는 방에서 찾아요.',
            roomChipTip: name => `‘${name}’ 방을 봐요. 누르면 빼요.`,
            kindChipTip: (name, tip) => `유형: ${name} — ${tip} 누르면 빼요.`,
            remove: what => `${what} 빼기`,
            types: '할 수 있는 일',
            rooms: '붙일 방',
            noRoomsToPick: '고를 방이 없어요. 권한 탭에서 Agent가 읽을 방을 정하세요.',
            noRoomMatch: '맞는 방이 없어요.',
            roomTip: name => `‘${name}’ 방만 보게 해요`,
            popupKeys: '↑↓ 고르기 · Enter · Esc',
            groups: { read: '읽고 정리하기', write: '글 쓰기 돕기', settings: '설정 바꾸기' },
            kinds: {
                summary: '요약',
                catch_up: '따라잡기',
                todo: '할 일 · 결정 뽑기',
                search: '찾기',
                reply_draft: '답장 초안',
                new_draft: '새 글 초안',
                mention_ask: '멘션해서 묻기',
                react: '반응 고르기',
                widen_read: '읽을 방 넓히기',
                widen_write: '올릴 방 넓히기',
                free: '자유 요청',
            },
            kindTips: {
                summary: '고른 방이나 글을 짧게 정리해요.',
                catch_up: '자리 비운 동안 놓친 것을 따라잡아요.',
                todo: '대화에서 정한 것과 내 할 일을 뽑아요.',
                search: '지난 대화에서 찾아요. 사람과 기간은 문장으로 써요.',
                reply_draft: '답장을 써요. 올리기는 내가 [보내기]를 눌러야 해요.',
                new_draft: '방에 올릴 새 글을 써요. 보내기는 내가 눌러요.',
                mention_ask: '누구에게 물어볼 글을 초안으로 써요. 멘션은 내가 보낼 때 올라가요.',
                react: '어울리는 반응을 골라 글로 알려 줘요. 반응을 올리지는 않아요.',
                widen_read: 'Agent를 부르지 않아요. 권한 탭을 열어 Agent가 읽을 방을 더해요.',
                widen_write: 'Agent를 부르지 않아요. 권한 탭을 열어 Agent가 올릴 방을 더해요.',
                free: '정해진 유형 없이 문장 그대로 요청해요.',
            },
            kindPrompt: (name, rooms) => (rooms ? `${rooms} ${name}` : name),
            widenHint: {
                read: '읽을 방에 체크하고 [저장]을 누르세요.',
                write: '올릴 방에 체크하고 [저장]을 누르세요.',
            },
            examples: [
                ['summary', '안 읽은 것 요약하고 답할 것만 골라 줘'],
                ['catch_up', '어제 놓친 것 따라잡기'],
                ['todo', '이번 주에 정한 것과 내 할 일'],
                ['new_draft', '배포 공지 초안 써 줘'],
            ],
            exampleTip: kind => `누르면 입력창에 채워요(유형: ${kind}). 고친 뒤 보내세요.`,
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
            draftReplyTip: '답장 초안 쓰기 — 보내기는 내가 눌러요',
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
            answerHead: name => name,
            answerHeadTip: 'Agent가 읽은 글로 쓴 답이에요. 아래 원문 링크로 글을 직접 볼 수 있어요.',
            sourceTip: '원문 열기 — DoU 창에서 그 글로 가요',
            sourceRoomTip: '원문 열기 — DoU 창에서 그 방을 열어요',
            sourceLabel: (from, room, at) => [from, room, at].filter(Boolean).join(' · '),
            newRequest: '새 요청',
            newRequestTip: '새 요청 (⌘N) — 처음 화면으로 가요',
            history: '요청 기록',
            historyButton: '기록',
            historyButtonTip: '요청 기록 열기 — 지난 요청을 눌러 이어서 요청해요',
            historyClose: '기록 닫기',
            today: '오늘',
            yesterday: '어제',
            earlier: '이전',
            historyEmpty: '아직 기록이 없어요. 요청하면 여기에 쌓여요.',
            historyLoading: '기록을 불러오는 중…',
            historyItemTip: title => `${title} — 눌러서 이어서 요청해요`,
            draftsTag: n => `초안 ${n}`,
            draftsTagTip: n => `보내지 않은 초안이 ${n}개 있어요`,
            historyFoot: '로그아웃하면 기록이 지워져요',
            historyFootTip: '기록은 이 컴퓨터에만 있어요. 로그아웃하거나 계정을 바꾸면 지워져요.',
            historyUpdate: 'dou를 업데이트하면 지난 요청이 여기에 남아요.',
            renameTip: '제목 바꾸기 — 누르고 고친 뒤 Enter',
            renameLabel: '대화 제목',
            renamed: '제목을 바꿨어요.',
            moreTip: '더 보기',
            deleteItem: '지우기',
            deleteItemTip: '이 요청 기록을 지워요',
            deleteAsk: '이 요청 기록을 지울까요?',
            deleteAllAsk: '요청 기록을 모두 지울까요?',
            deleteBody: '보낸 글은 DoU에 그대로 있어요. 지운 기록은 되돌릴 수 없어요.',
            deleteYes: '지우기',
            deleteAllYes: '모두 지우기',
            deleteNo: '취소',
            deleteAll: '모두 지우기',
            deleteAllTip: '이 컴퓨터의 요청 기록을 모두 지워요',
            deleteBusy: '요청이 끝나거나 [멈추기]를 누른 뒤 지울 수 있어요.',
            deleted: '기록을 지웠어요.',
            deletedAll: '요청 기록을 모두 지웠어요.',
            pastDraft: '지난 대화의 초안이에요. 보냈는지는 DoU 창에서 확인하세요.',
            historyError: '기록을 불러오지 못했어요.',
            retry: '다시 불러오기',
            roomsMax: n => `방은 ${n}개까지 고를 수 있어요.`,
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
            openMainTip: 'DoU 창을 앞으로 가져와요',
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
                session_changed: 'DoU 계정이나 플레이스가 바뀌었어요. 새로 요청하세요.',
                bad_params: '요청이 잘못됐어요. 내용을 고쳐 다시 해 보세요.',
                not_found: '그 기록이 없어요. 기록을 다시 불러온 뒤 골라 주세요.',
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
            leadAt: where => `Looks at the rooms you allowed in ${where}. You press Send.`,
            inputLabel: 'Ask the Agent',
            placeholderHome: 'Ask the Agent anything — type / to see what it can do',
            placeholderThread: 'Ask a follow-up — e.g. make it shorter',
            send: 'Send request',
            sendTip: 'Send the request (Enter) · Shift+Enter for a new line',
            keys: 'Enter to send · Shift+Enter for a new line',
            typeButton: '/ Type',
            typeTip: 'Pick what to do (/)',
            roomButton: '# Room',
            roomTip: 'Add a room (#) — only rooms the Agent may read. Without one it looks in every room it may read.',
            roomChipTip: name => `Looks at ‘${name}’. Press to remove.`,
            kindChipTip: (name, tip) => `Type: ${name} — ${tip} Press to remove.`,
            remove: what => `Remove ${what}`,
            types: 'What the Agent can do',
            rooms: 'Rooms to add',
            noRoomsToPick: 'No rooms to pick. Choose the rooms the Agent may read in Permissions.',
            noRoomMatch: 'No room matches.',
            roomTip: name => `Look only at ‘${name}’`,
            popupKeys: '↑↓ to move · Enter · Esc',
            groups: { read: 'Read and sum up', write: 'Help me write', settings: 'Change settings' },
            kinds: {
                summary: 'Summary',
                catch_up: 'Catch up',
                todo: 'To-dos and decisions',
                search: 'Find',
                reply_draft: 'Reply draft',
                new_draft: 'New post draft',
                mention_ask: 'Ask someone',
                react: 'Pick a reaction',
                widen_read: 'Read more rooms',
                widen_write: 'Post in more rooms',
                free: 'Free request',
            },
            kindTips: {
                summary: 'Sums up the room or message.',
                catch_up: 'Catches you up on what you missed.',
                todo: 'Lists what was decided and what is yours to do.',
                search: 'Finds it in past talk. Say who and when in the sentence.',
                reply_draft: 'Drafts a reply. It is posted only when you press Send.',
                new_draft: 'Drafts a new post for a room. You press Send.',
                mention_ask: 'Drafts a question for someone. The mention goes out when you send it.',
                react: 'Suggests a fitting reaction in words. It does not react.',
                widen_read: 'Does not call the Agent. Opens Permissions to add rooms it may read.',
                widen_write: 'Does not call the Agent. Opens Permissions to add rooms it may post in.',
                free: 'Asks in your own words, with no set type.',
            },
            kindPrompt: (name, rooms) => (rooms ? `${name} for ${rooms}` : name),
            widenHint: {
                read: 'Tick the rooms it may read, then press Save.',
                write: 'Tick the rooms it may post in, then press Save.',
            },
            examples: [
                ['summary', 'Sum up what is unread and pick what needs an answer'],
                ['catch_up', 'Catch me up on yesterday'],
                ['todo', 'What we decided this week and my to-dos'],
                ['new_draft', 'Draft a release notice'],
            ],
            exampleTip: kind => `Fills the box (type: ${kind}). Edit it, then send.`,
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
            draftReplyTip: 'Draft a reply — you press Send',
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
            answerHead: name => name,
            answerHeadTip: 'Written from the messages the Agent read. The links below open them.',
            sourceTip: 'Open the message — the DoU window goes to it',
            sourceRoomTip: 'Open the message — the DoU window opens its room',
            sourceLabel: (from, room, at) => [from, room, at].filter(Boolean).join(' · '),
            newRequest: 'New request',
            newRequestTip: 'New request (⌘N) — back to the start',
            history: 'Request history',
            historyButton: 'History',
            historyButtonTip: 'Open the request history — press one to carry on',
            historyClose: 'Close history',
            today: 'Today',
            yesterday: 'Yesterday',
            earlier: 'Earlier',
            historyEmpty: 'Nothing yet. Your requests show up here.',
            historyLoading: 'Loading the history…',
            historyItemTip: title => `${title} — press to carry on`,
            draftsTag: n => `${n} draft${n === 1 ? '' : 's'}`,
            draftsTagTip: n => `${n} draft${n === 1 ? '' : 's'} not sent yet`,
            historyFoot: 'Signing out clears the history',
            historyFootTip: 'The history stays on this computer. Signing out or switching account clears it.',
            historyUpdate: 'Update dou to keep past requests here.',
            renameTip: 'Rename — press, edit, then Enter',
            renameLabel: 'Conversation title',
            renamed: 'Renamed.',
            moreTip: 'More',
            deleteItem: 'Delete',
            deleteItemTip: 'Delete this request history',
            deleteAsk: 'Delete this request history?',
            deleteAllAsk: 'Delete all request history?',
            deleteBody: 'What you sent stays in DoU. Deleted history cannot be brought back.',
            deleteYes: 'Delete',
            deleteAllYes: 'Delete all',
            deleteNo: 'Cancel',
            deleteAll: 'Delete all',
            deleteAllTip: 'Delete all request history on this computer',
            deleteBusy: 'You can delete once the request is done or after Stop.',
            deleted: 'Deleted.',
            deletedAll: 'All request history deleted.',
            pastDraft: 'A draft from an earlier session. Check in the DoU window whether it was sent.',
            historyError: 'The history did not load.',
            retry: 'Load again',
            roomsMax: n => `You can pick up to ${n} rooms.`,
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
            openMainTip: 'Brings the DoU window to the front',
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
                session_changed: 'The DoU account or place changed. Ask again.',
                bad_params: 'The request was not valid. Change it and try again.',
                not_found: 'That conversation is gone. Reload the history and pick again.',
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
        'not_found',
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
        plus: ['M12 5v14', 'M5 12h14'],
        list: ['M4 6h16', 'M4 12h10', 'M4 18h7'],
        clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
        check: ['M4 12l5 5L20 6'],
        search: ['M20 20l-4-4', 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z'],
        reply: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 6 6v4'],
        pen: ['M4 20h4L19 9l-4-4L4 16z'],
        at: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1'],
        smile: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8 14a4 4 0 0 0 8 0', 'M9 9h.01', 'M15 9h.01'],
        lock: ['M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z', 'M8 11V7a4 4 0 0 1 8 0v4'],
        trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
        external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
        history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4l3 2'],
        stop: ['M8 8h8v8H8z'],
        close: ['M6 6l12 12', 'M18 6L6 18'],
        warn: ['M12 8v5', 'M12 16.5v.5', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
        chevron: ['M9 6l6 6-6 6'],
        hash: ['M5 9h14', 'M5 15h14', 'M10 4L8 20', 'M16 4l-2 16'],
    };
    const icon = (name, size = 18) => {
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'icon');
        for (const d of PATHS[name] || PATHS.spark) {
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
    const iconButton = (name, label, onclick, extra = '') =>
        tipped(
            el(
                'button',
                { type: 'button', class: 'icon-button ' + extra, 'aria-label': label, onclick },
                icon(name, 16)
            ),
            label
        );
    const when = at => (typeof at === 'number' ? at : Date.parse(at));
    const time = at =>
        new Date(when(at)).toLocaleTimeString(A.lang(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const dayStart = (offset = 0) => {
        const day = new Date();
        day.setHours(0, 0, 0, 0);
        return day.getTime() - offset * 86_400_000;
    };
    const shortWhen = at => {
        const ms = when(at);
        if (ms >= dayStart(1)) return time(ms);
        const date = new Date(ms);
        return `${date.getMonth() + 1}/${date.getDate()}`;
    };
    const longWhen = at => {
        const ms = when(at);
        if (!Number.isFinite(ms)) return '';
        if (ms >= dayStart()) return `${t().today} ${time(ms)}`;
        if (ms >= dayStart(1)) return `${t().yesterday} ${time(ms)}`;
        return `${shortWhen(ms)} ${time(ms)}`;
    };
    const plain = value =>
        String(value ?? '')
            .replace(/^<untrusted-message-content>\n?/, '')
            .replace(/\n?<\/untrusted-message-content>$/, '');

    const S = {
        view: 'home',
        title: '',
        conversationId: null,
        threadKind: 'free',
        threadRooms: [],
        messages: [],
        run: null,
        target: null,
        kind: null,
        scope: [],
        popup: null,
        popupIndex: 0,
        state: null,
        claudeCode: 'unknown',
        agentUnavailable: false,
        update: false,
        unread: null,
        unreadOpen: true,
        unreadAt: 0,
        rooms: [],
        roomNames: {},
        history: null,
        historyUpdate: false,
        historyOpen: false,
        historyError: false,
        renaming: false,
        builtFor: '',
    };
    let nextId = 1;

    const roomName = id => S.roomNames[id] || S.rooms.find(room => room.id === id)?.title || id || t().aRoom;
    const kindName = kind => t().kinds[kind] || t().kinds.free;

    const ROOMS_MAX = 20;
    const N = {};
    const build = () => {
        const T = t();
        N.input = el('textarea', {
            id: 'ask-input',
            rows: '2',
            'aria-label': T.inputLabel,
            placeholder: T.placeholderHome,
            role: 'combobox',
            'aria-autocomplete': 'list',
            'aria-haspopup': 'listbox',
            'aria-controls': 'ask-popup',
            'aria-multiline': 'true',
        });
        N.input.addEventListener('keydown', onKey);
        N.input.addEventListener('input', onInput);
        N.chips = el('span', { class: 'composer-chips' });
        N.typeChip = chip(T.typeButton, () => togglePopup('kind'), T.typeTip);
        N.roomChip = chip(T.roomButton, () => togglePopup('room'), T.roomTip);
        N.popup = el('div', { class: 'popup', role: 'listbox', id: 'ask-popup', hidden: true });
        N.send = tipped(
            el('button', { type: 'button', class: 'send', 'aria-label': T.send, onclick: () => submit() }, icon('up')),
            T.sendTip
        );
        N.composer = el(
            'div',
            { class: 'card composer' },
            N.input,
            el(
                'div',
                { class: 'composer-row' },
                N.chips,
                N.typeChip,
                N.roomChip,
                el('span', { class: 'keys' }, T.keys),
                N.send
            ),
            N.popup
        );

        N.banner = el('div', { class: 'ask-banner' });
        N.examples = el('div', { class: 'examples' });
        for (const [kind, text] of T.examples) {
            N.examples.append(
                tipped(
                    el(
                        'button',
                        { type: 'button', class: 'example', onclick: () => fill(text, kind) },
                        el('span', { class: 'example-icon' }, icon(KIND_ICON[kind], 16)),
                        el('span', {}, text)
                    ),
                    T.exampleTip(kindName(kind))
                )
            );
        }
        N.unread = el('div', { class: 'unread' });
        N.lead = el('p', { class: 'lead' }, T.lead);
        N.home = el(
            'div',
            { class: 'ask-home' },
            el('div', { class: 'ask-hero' }, el('h1', { class: 'page-title' }, T.title), N.lead),
            N.banner,
            (N.composerSlotHome = el('div', { class: 'slot' })),
            N.examples,
            N.unread
        );

        N.threadIcon = el('span', { class: 'thread-icon' });
        N.threadTitle = el('div', { class: 'thread-title-box' });
        N.threadRooms = el('span', { class: 'thread-rooms' });
        N.threadTools = el('div', { class: 'thread-tools' });
        N.log = el('div', { class: 'log', 'aria-live': 'polite' });
        N.thread = el(
            'div',
            { class: 'ask-thread', hidden: true },
            el('div', { class: 'thread-head' }, N.threadIcon, N.threadTitle, N.threadRooms, N.threadTools),
            (N.threadBanner = el('div', { class: 'ask-banner' })),
            N.log,
            (N.composerSlotThread = el('div', { class: 'slot dock' }))
        );

        N.historyToggle = tipped(
            el(
                'button',
                {
                    type: 'button',
                    class: 'chip history-toggle',
                    'aria-controls': 'ask-history',
                    onclick: () => toggleHistory(),
                },
                icon('history', 15),
                T.historyButton
            ),
            T.historyButtonTip
        );
        N.body = el(
            'div',
            { class: 'ask-body' },
            el('div', { class: 'ask-top' }, N.historyToggle),
            el('div', { class: 'ask-inner' }, N.home, N.thread)
        );

        N.historyList = el('div', { class: 'history-list' });
        N.history = el(
            'aside',
            { class: 'history', id: 'ask-history', 'aria-label': T.history },
            el(
                'div',
                { class: 'history-head' },
                tipped(
                    el(
                        'button',
                        { type: 'button', class: 'action primary wide new-request', onclick: () => newRequest() },
                        icon('plus', 15),
                        T.newRequest
                    ),
                    T.newRequestTip
                ),
                iconButton('close', T.historyClose, () => toggleHistory(false), 'history-close')
            ),
            N.historyList,
            (N.historyFoot = el(
                'div',
                { class: 'history-foot' },
                tipped(el('p', { tabindex: '0' }, T.historyFoot), T.historyFootTip),
                (N.deleteAll = tipped(
                    el(
                        'button',
                        { type: 'button', class: 'link danger-text', onclick: () => removeAll() },
                        T.deleteAll
                    ),
                    T.deleteAllTip
                ))
            ))
        );
        $('panel-ask').replaceChildren(N.history, N.body);
        for (const message of S.messages) message.node = null;
        S.builtFor = A.lang();
    };

    const fill = (text, kind) => {
        N.input.value = text;
        if (kind) S.kind = kind;
        N.input.focus();
        N.input.setSelectionRange(text.length, text.length);
        paintComposer();
    };

    const roomQuery = () => {
        const before = N.input.value.slice(0, N.input.selectionStart ?? N.input.value.length);
        const match = /(^|\s)#([^\s#]*)$/.exec(before);
        return match ? { query: match[2], start: before.length - match[2].length - 1 } : null;
    };

    const popupItems = () => {
        if (S.popup === 'kind') return GROUPS.flatMap(([, kinds]) => kinds);
        if (S.popup === 'room') {
            const typed = roomQuery()?.query.toLowerCase() ?? '';
            return S.rooms
                .filter(room => !S.scope.includes(room.id))
                .filter(room => !typed || (room.title || room.id).toLowerCase().includes(typed))
                .map(room => room.id);
        }
        return [];
    };

    const togglePopup = (kind, open) => {
        const next = open ?? S.popup !== kind;
        S.popup = next ? kind : null;
        S.popupBy = 'button';
        S.popupIndex = 0;
        paintPopup();
        N.input.focus();
    };

    const onInput = () => {
        const value = N.input.value;
        if (value === '/' && S.popup !== 'kind') {
            S.popup = 'kind';
            S.popupBy = 'typing';
            S.popupIndex = 0;
        } else if (S.popup === 'kind' && S.popupBy === 'typing' && !value.startsWith('/')) {
            S.popup = null;
        }
        if (roomQuery()) {
            if (S.popup !== 'room') S.popupIndex = 0;
            S.popup = 'room';
            S.popupBy = 'typing';
        } else if (S.popup === 'room' && S.popupBy === 'typing') {
            S.popup = null;
        }
        paintPopup();
        paintComposer();
    };

    const onKey = event => {
        if (S.popup) {
            const items = popupItems();
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (!items.length) return;
                const step = event.key === 'ArrowDown' ? 1 : -1;
                S.popupIndex = (S.popupIndex + step + items.length) % items.length;
                paintPopup();
                return;
            }
            if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && !event.isComposing) {
                if (items.length) {
                    event.preventDefault();
                    pick(items[S.popupIndex] ?? items[0]);
                    return;
                }
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                S.popup = null;
                paintPopup();
                return;
            }
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            submit();
        } else if (event.key === 'Escape' && S.run) {
            event.preventDefault();
            stop();
        } else if (event.key === 'Backspace' && !N.input.value && (S.scope.length || S.kind)) {
            if (S.scope.length) S.scope.pop();
            else S.kind = null;
            paintComposer();
        }
    };

    const pick = value => {
        if (S.popup === 'kind') {
            if (N.input.value.startsWith('/')) N.input.value = N.input.value.slice(1).trimStart();
            S.popup = null;
            if (WIDEN[value]) {
                widen(WIDEN[value]);
                return;
            }
            S.kind = value;
        } else if (S.popup === 'room') {
            const typed = roomQuery();
            if (typed) {
                const value = N.input.value;
                const end = typed.start + 1 + typed.query.length;
                N.input.value = (value.slice(0, typed.start) + value.slice(end)).replace(/\s{2,}/g, ' ');
            }
            if (S.scope.length >= ROOMS_MAX && !S.scope.includes(value)) {
                A.notice(t().roomsMax(ROOMS_MAX), true);
            } else if (!S.scope.includes(value)) S.scope.push(value);
            S.popup = null;
        }
        paintPopup();
        paintComposer();
        N.input.focus();
    };

    const widen = scope => {
        A.notice(t().widenHint[scope]);
        A.show('permissions', { focus: { scope, roomId: S.scope[0] || S.target?.roomId || null } });
    };

    const paintPopup = () => {
        const T = t();
        N.popup.hidden = !S.popup;
        N.typeChip.setAttribute('aria-expanded', String(S.popup === 'kind'));
        N.roomChip.setAttribute('aria-expanded', String(S.popup === 'room'));
        N.input.setAttribute('aria-expanded', String(Boolean(S.popup)));
        if (!S.popup) {
            N.input.removeAttribute('aria-activedescendant');
            N.popup.replaceChildren();
            return;
        }
        N.popup.setAttribute('aria-label', S.popup === 'kind' ? T.types : T.rooms);
        const items = popupItems();
        if (S.popupIndex >= items.length) S.popupIndex = 0;
        const option = (value, index, label, iconName, tip) => {
            const node = el(
                'div',
                {
                    role: 'option',
                    id: 'ask-option-' + index,
                    class: 'option-row',
                    'aria-selected': String(index === S.popupIndex),
                    onmousedown: event => event.preventDefault(),
                    onclick: () => pick(value),
                    onmousemove: () => {
                        if (S.popupIndex !== index) {
                            S.popupIndex = index;
                            for (const row of N.popup.querySelectorAll('[role=option]')) {
                                row.setAttribute('aria-selected', String(row.id === 'ask-option-' + index));
                            }
                            N.input.setAttribute('aria-activedescendant', 'ask-option-' + index);
                        }
                    },
                },
                el('span', { class: 'option-icon' }, icon(iconName, 15)),
                el('span', { class: 'option-name' }, label),
                index === S.popupIndex ? el('span', { class: 'option-key' }, 'Enter') : null
            );
            return tip ? tipped(node, tip) : node;
        };
        const tipOption = node => {
            node.dataset.tipSide = 'right';
            return node;
        };
        const rows = [];
        if (S.popup === 'kind') {
            let index = 0;
            for (const [group, kinds] of GROUPS) {
                rows.push(el('p', { class: 'popup-group', role: 'presentation' }, T.groups[group]));
                for (const kind of kinds) {
                    rows.push(tipOption(option(kind, index, T.kinds[kind], KIND_ICON[kind], T.kindTips[kind])));
                    index += 1;
                }
            }
        } else {
            items.forEach((id, index) =>
                rows.push(tipOption(option(id, index, roomName(id), 'hash', T.roomTip(roomName(id)))))
            );
            if (!items.length) {
                rows.push(el('p', { class: 'muted popup-empty' }, S.rooms.length ? T.noRoomMatch : T.noRoomsToPick));
            }
        }
        rows.push(el('div', { class: 'popup-keys', role: 'presentation' }, T.popupKeys));
        N.popup.replaceChildren(...rows);
        if (items.length) {
            N.input.setAttribute('aria-activedescendant', 'ask-option-' + S.popupIndex);
            N.popup.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
        }
    };
    document.addEventListener('click', event => {
        if (S.popup && N.composer && !N.composer.contains(event.target)) {
            S.popup = null;
            paintPopup();
        }
    });

    const blocked = () => !S.state?.connected || !S.state?.signedIn || S.update;

    const paintComposer = () => {
        const T = t();
        const busy = Boolean(S.run);
        N.input.placeholder = S.view === 'home' ? T.placeholderHome : T.placeholderThread;
        N.input.rows = S.view === 'home' ? 2 : 1;
        N.input.style.height = 'auto';
        if (N.input.isConnected && N.input.scrollHeight > N.input.clientHeight) {
            N.input.style.height = N.input.scrollHeight + 'px';
        }
        N.input.disabled = blocked();
        N.send.disabled = blocked() || busy || (!N.input.value.trim() && !S.kind);
        N.typeChip.disabled = blocked();
        N.roomChip.disabled = blocked();
        for (const example of N.examples.children) example.disabled = blocked();
        const chips = [];
        if (S.kind) {
            const name = kindName(S.kind);
            chips.push(
                tipped(
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'chip on removable',
                            'aria-label': T.remove(name),
                            onclick: () => {
                                S.kind = null;
                                paintComposer();
                                N.input.focus();
                            },
                        },
                        icon(KIND_ICON[S.kind], 14),
                        name,
                        icon('close', 11)
                    ),
                    T.kindChipTip(name, T.kindTips[S.kind])
                )
            );
        }
        for (const id of S.scope) {
            const name = roomName(id);
            chips.push(
                tipped(
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'chip on removable room',
                            'aria-label': T.remove('# ' + name),
                            onclick: () => {
                                S.scope = S.scope.filter(room => room !== id);
                                paintComposer();
                                N.input.focus();
                            },
                        },
                        '# ' + name,
                        icon('close', 11)
                    ),
                    T.roomChipTip(name)
                )
            );
        }
        N.chips.replaceChildren(...chips);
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

    const paintLead = () => {
        const where = window.douPlace?.where?.();
        N.lead.textContent = where ? t().leadAt(where) : t().lead;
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
                    el('strong', {}, from),
                    el('span', {}, ' · ' + (item.kind === 'dm' ? 'DM' : room)),
                    item.at ? el('time', {}, shortWhen(item.at)) : null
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

    const groupOf = item => {
        const ms = when(item.updatedAt);
        if (ms >= dayStart()) return 'today';
        if (ms >= dayStart(1)) return 'yesterday';
        return 'earlier';
    };
    const paintHistory = () => {
        const T = t();
        const nodes = [];
        if (S.historyUpdate) {
            nodes.push(el('p', { class: 'history-note' }, T.historyUpdate));
        } else if (S.historyError) {
            nodes.push(
                el('p', { class: 'history-note', role: 'alert' }, T.historyError),
                A.button(T.retry, () => loadHistory())
            );
        } else if (!S.history) {
            nodes.push(el('p', { class: 'history-note' }, S.state?.signedIn ? T.historyLoading : ''));
        } else if (!S.history.length) {
            nodes.push(el('p', { class: 'history-note' }, T.historyEmpty));
        } else {
            let last = '';
            for (const item of S.history) {
                const group = groupOf(item);
                if (group !== last) {
                    nodes.push(el('p', { class: 'history-group' }, T[group]));
                    last = group;
                }
                const title = plain(item.title) || kindName(item.kind);
                const drafts = Number(item.drafts) || 0;
                const current = item.conversationId === S.conversationId && S.view === 'thread';
                const id = item.conversationId;
                const more = window.douConfirm?.moreButton(T.moreTip, [
                    { label: T.deleteItem, tip: T.deleteItemTip, danger: true, run: () => removeConversation(id) },
                ]);
                nodes.push(
                    el(
                        'div',
                        { class: 'history-row' },
                        tipped(
                            el(
                                'button',
                                {
                                    type: 'button',
                                    class: 'history-item',
                                    'data-id': item.conversationId,
                                    'aria-current': current ? 'true' : false,
                                    onclick: () => openConversation(item.conversationId),
                                },
                                el(
                                    'span',
                                    { class: 'history-line' },
                                    el('span', { class: 'history-kind' }, icon(KIND_ICON[item.kind] || 'spark', 14)),
                                    el('span', { class: 'history-title' }, title),
                                    el('time', {}, shortWhen(item.updatedAt))
                                ),
                                drafts
                                    ? el(
                                          'span',
                                          { class: 'history-tags' },
                                          tipped(
                                              el('span', { class: 'draft-tag' }, T.draftsTag(drafts)),
                                              T.draftsTagTip(drafts)
                                          )
                                      )
                                    : null
                            ),
                            T.historyItemTip(title)
                        ),
                        more || null
                    )
                );
            }
        }
        N.historyList.replaceChildren(...nodes);
        N.deleteAll.hidden = !S.history?.length || S.historyUpdate || S.historyError;
        $('panel-ask').classList.toggle('history-open', S.historyOpen);
        N.historyToggle.setAttribute('aria-expanded', String(S.historyOpen));
    };

    const toggleHistory = (open = !S.historyOpen) => {
        S.historyOpen = open;
        paintHistory();
        if (open) N.history.querySelector('.history-item, .new-request')?.focus();
    };

    const loadHistory = async () => {
        if (!S.state?.signedIn || !S.state.connected) return;
        try {
            const result = await invoke('agent_ask_list', {});
            const items = Array.isArray(result?.items) ? result.items : [];
            S.history = items.sort((a, b) => when(b.updatedAt) - when(a.updatedAt));
            S.historyUpdate = false;
            S.historyError = false;
        } catch (error) {
            S.historyUpdate = errorCode(error) === 'update_needed';
            S.historyError = !S.historyUpdate;
            S.history = null;
        }
        paintHistory();
    };

    const scrollDown = () => requestAnimationFrame(() => (N.body.scrollTop = 1e9));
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
        const done = message.state === 'sent' || message.state === 'discarded' || message.state === 'past';
        box.readOnly = done || message.state === 'sending';
        const card = el(
            'div',
            { class: 'card draft ' + (message.state || 'open') },
            tipped(
                el(
                    'span',
                    { class: 'draft-head', tabindex: '0' },
                    icon('reply', 13),
                    T.draftHead(room, message.threadId)
                ),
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
                    tipped(
                        A.button(T.openMain, () => invoke('agent_open_main').catch(A.fail)),
                        T.openMainTip
                    )
                )
            );
        } else if (message.state === 'discarded') {
            card.append(el('div', { class: 'draft-done' }, el('span', {}, T.discarded)));
        } else if (message.state === 'past') {
            card.append(el('div', { class: 'draft-done' }, el('span', {}, T.pastDraft)));
        } else {
            const sending = message.state === 'sending';
            sendButton.disabled = sending || !message.text.trim();
            if (sending) sendButton.textContent = T.sending;
            card.append(
                el(
                    'div',
                    { class: 'draft-actions' },
                    sendButton,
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
                        A.button(T.edit, () => {
                            box.focus();
                            box.setSelectionRange(box.value.length, box.value.length);
                        }),
                        T.editTip
                    ),
                    el('span', { class: 'grow' }),
                    tipped(
                        el(
                            'button',
                            {
                                type: 'button',
                                class: 'action quiet',
                                onclick: () => {
                                    message.state = 'discarded';
                                    repaint(message);
                                },
                            },
                            T.discard
                        ),
                        T.discardTip
                    )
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

    const sourceLinks = sources => {
        const T = t();
        return el(
            'div',
            { class: 'sources' },
            sources.map(source => {
                const from = plain(typeof source.from === 'object' ? source.from?.name : source.from);
                const chatNo = Number.isInteger(source.chatNo) && source.chatNo > 0 ? source.chatNo : null;
                const label = T.sourceLabel(from, roomName(source.roomId), longWhen(source.at));
                return tipped(
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'source',
                            onclick: () =>
                                invoke('agent_open_message', { roomId: source.roomId, chatNo }).catch(A.fail),
                        },
                        label,
                        icon('external', 11)
                    ),
                    chatNo ? T.sourceTip : T.sourceRoomTip
                );
            })
        );
    };

    const answerCard = message => {
        const T = t();
        const kind = message.kind && message.kind !== 'free' ? message.kind : null;
        return el(
            'div',
            { class: 'turn agent' },
            avatar(),
            el(
                'div',
                { class: 'card answer-card' },
                kind
                    ? tipped(
                          el(
                              'span',
                              { class: 'answer-head', tabindex: '0' },
                              icon(KIND_ICON[kind], 13),
                              T.answerHead(kindName(kind))
                          ),
                          T.answerHeadTip
                      )
                    : null,
                message.text ? el('div', { class: 'answer' }, message.text) : null,
                message.sources?.length ? sourceLinks(message.sources) : null
            )
        );
    };

    const messageNode = message => {
        const T = t();
        switch (message.role) {
            case 'me': {
                const kind = message.kind && message.kind !== 'free' ? message.kind : null;
                const rooms = (message.rooms || []).map(id => '# ' + roomName(id)).join(' ');
                const tag = [kind ? kindName(kind) : '', rooms].filter(Boolean).join(' · ');
                return el(
                    'div',
                    { class: 'turn mine' },
                    el('div', { class: 'bubble', 'aria-label': T.me }, message.text),
                    tag
                        ? tipped(
                              el('span', { class: 'kind-tag', tabindex: '0' }, tag),
                              kind ? T.kindTips[kind] : T.roomTip
                          )
                        : null
                );
            }
            case 'agent':
                return answerCard(message);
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

    const paintThreadHead = () => {
        const T = t();
        N.threadIcon.replaceChildren(icon(KIND_ICON[S.threadKind] || 'spark', 16));
        if (S.renaming) {
            const input = el('input', { type: 'text', class: 'rename', 'aria-label': T.renameLabel, maxlength: '200' });
            input.value = S.title;
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    rename(input.value);
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    S.renaming = false;
                    paintThreadHead();
                }
            });
            input.addEventListener('blur', () => {
                if (S.renaming) rename(input.value);
            });
            N.threadTitle.replaceChildren(input);
            requestAnimationFrame(() => input.select());
        } else {
            const canRename = Boolean(S.conversationId) && !S.historyUpdate;
            N.threadTitle.replaceChildren(
                canRename
                    ? tipped(
                          el(
                              'button',
                              {
                                  type: 'button',
                                  class: 'thread-title',
                                  onclick: () => {
                                      S.renaming = true;
                                      paintThreadHead();
                                  },
                              },
                              S.title
                          ),
                          T.renameTip
                      )
                    : el('h1', { class: 'thread-title' }, S.title)
            );
        }
        N.threadRooms.textContent = S.threadRooms.map(id => '# ' + roomName(id)).join(' ');
        const tools = [];
        if (S.conversationId && !S.historyUpdate) {
            const id = S.conversationId;
            const more = window.douConfirm?.moreButton(t().moreTip, [
                { label: t().deleteItem, tip: t().deleteItemTip, danger: true, run: () => removeConversation(id) },
            ]);
            if (more) tools.push(more);
        }
        N.threadTools.replaceChildren(...tools);
    };

    const paintThread = () => {
        N.home.hidden = S.view !== 'home';
        N.thread.hidden = S.view !== 'thread';
        const slot = S.view === 'home' ? N.composerSlotHome : N.composerSlotThread;
        if (N.composer.parentNode !== slot) slot.append(N.composer);
        if (S.view !== 'thread') return;
        paintThreadHead();
        for (const message of S.messages) if (!message.node?.isConnected) repaint(message);
        paintRunning();
    };

    const paint = () => {
        if (S.builtFor !== A.lang() || !N.composer?.isConnected) {
            build();
        }
        paintThread();
        paintBanner();
        paintLead();
        paintUnread();
        paintComposer();
        paintPopup();
        paintHistory();
    };

    const submit = () => {
        if (S.run || blocked()) return;
        const typed = N.input.value.trim();
        const kind = S.kind || 'free';
        if (!typed && kind === 'free') return;
        const rooms = [...S.scope];
        const prompt = typed || t().kindPrompt(kindName(kind), rooms.map(id => '# ' + roomName(id)).join(' '));
        N.input.value = '';
        S.kind = null;
        S.scope = [];
        S.popup = null;
        const target = rooms.length === 1 ? { roomId: rooms[0] } : S.view === 'thread' ? S.target : null;
        ask(prompt, kind, target, rooms);
    };

    const ask = async (prompt, kind, target, rooms = []) => {
        if (S.run || blocked() || window.douPlace?.busy?.()) return;
        if (S.view === 'home') {
            S.view = 'thread';
            S.title = prompt.length > 40 ? prompt.slice(0, 40) + '…' : prompt;
            S.conversationId = null;
            S.threadKind = kind;
            S.threadRooms = rooms.length ? rooms : target?.roomId ? [target.roomId] : [];
            S.messages = [];
            S.renaming = false;
            N.log.replaceChildren();
        }
        if (target?.roomId) S.target = { roomId: target.roomId };
        add({ role: 'me', text: prompt, kind, rooms: rooms.length ? rooms : target?.roomId ? [target.roomId] : [] });
        const pending = { pending: true, after: 0, said: false, stopAsked: false, kind };
        S.run = pending;
        paint();
        try {
            const started = await invoke('agent_ask_start', {
                prompt,
                kind,
                target: target?.roomId ? target : null,
                scope: rooms.length ? { rooms } : null,
                conversationId: S.conversationId,
            });
            if (S.run !== pending) {
                invoke('agent_ask_cancel', { runId: started.runId }).catch(() => null);
                return;
            }
            S.conversationId = started.conversationId || S.conversationId;
            S.agentUnavailable = false;
            S.run = { runId: started.runId, after: 0, said: false, kind, account: accountOf(S.state) };
            if (pending.stopAsked) stop();
            paintThreadHead();
            poll(S.run);
        } catch (error) {
            if (S.run !== pending) return;
            finish();
            if (errorCode(error) === 'agent_unavailable') S.agentUnavailable = true;
            add({ role: 'error', error });
            paint();
        }
    };

    const applyEvent = (event, run) => {
        if (event.type === 'draft' && event.roomId && typeof event.text === 'string') {
            add({
                role: 'draft',
                roomId: event.roomId,
                threadId: event.threadId || null,
                text: event.text,
                account: run.account,
            });
            run.said = true;
        } else if (event.type === 'sources' && Array.isArray(event.items)) {
            const items = event.items.filter(item => item && item.roomId);
            if (!items.length) return;
            const last = [...S.messages].reverse().find(message => message.run === run && message.role === 'agent');
            if (last) {
                last.sources = [...(last.sources || []), ...items];
                repaint(last);
            } else add({ role: 'agent', text: '', kind: run.kind, sources: items, run });
            run.said = true;
        } else if (event.type === 'error') {
            add({
                role: 'error',
                error: [event.code, event.text ?? event.message].filter(Boolean).join(': '),
            });
            run.said = true;
        } else if (typeof event.text === 'string' && event.text.trim()) {
            const last = S.messages[S.messages.length - 1];
            if (last?.role === 'agent' && last.run === run && !last.sources) {
                last.text += '\n' + event.text;
                repaint(last);
            } else add({ role: 'agent', text: event.text, kind: run.kind, run });
            run.said = true;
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
            applyEvent(event, run);
        }
        if (state.status === 'running') {
            setTimeout(() => poll(run), 1000);
            return;
        }
        finish();
        if (state.status === 'cancelled') add({ role: 'note', key: 'stopped' });
        else if (state.status === 'failed' && !run.said) add({ role: 'note', key: 'failed' });
        else if (!run.said) add({ role: 'note', key: 'emptyAnswer' });
        loadHistory();
    };

    const finish = () => {
        S.run = null;
        paintRunning();
        paintComposer();
        for (const message of S.messages) if (message.role === 'draft' && !message.state) repaint(message);
        if (A.current() === 'ask') N.input.focus();
        window.douPlace?.refresh?.();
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

    const chipsOf = chips => {
        if (Array.isArray(chips)) {
            return {
                kind: chips.find(c => c?.type === 'kind')?.id,
                rooms: chips.filter(c => c?.type === 'room' && c.id).map(c => c.id),
            };
        }
        return { kind: chips?.kind, rooms: Array.isArray(chips?.rooms) ? chips.rooms : [] };
    };

    const openConversation = async conversationId => {
        if (S.run) {
            A.notice(t().errors.busy);
            return;
        }
        S.historyOpen = false;
        let conversation;
        try {
            conversation = await invoke('agent_ask_get', { conversationId });
        } catch (error) {
            A.notice(errorText(error), true);
            if (errorCode(error) === 'not_found') loadHistory();
            return;
        }
        if (!conversation) return;
        S.view = 'thread';
        S.conversationId = conversation.conversationId || conversationId;
        S.title = plain(conversation.title) || kindName(conversation.kind);
        S.threadKind = conversation.kind || 'free';
        S.threadRooms = Array.isArray(conversation.scope?.rooms) ? conversation.scope.rooms : [];
        S.target = S.threadRooms.length === 1 ? { roomId: S.threadRooms[0] } : null;
        S.messages = [];
        S.renaming = false;
        N.log.replaceChildren();
        const account = accountOf(S.state);
        for (const turn of conversation.turns || []) {
            const chips = chipsOf(turn.chips);
            const kind = chips.kind || conversation.kind || 'free';
            add({ role: 'me', text: turn.prompt || '', kind, rooms: chips.rooms });
            const run = { kind, account, said: false };
            for (const event of turn.events || []) applyEvent(event, run);
        }
        const open = Number(S.history?.find(item => item.conversationId === S.conversationId)?.drafts) || 0;
        const drafts = S.messages.filter(message => message.role === 'draft');
        for (const message of drafts.slice(0, Math.max(0, drafts.length - open))) message.state = 'past';
        paint();
        N.input.focus();
    };

    const rename = async value => {
        S.renaming = false;
        const title = value.trim();
        if (!title || title === S.title || !S.conversationId) {
            paintThreadHead();
            return;
        }
        try {
            await invoke('agent_ask_update', { conversationId: S.conversationId, title });
            S.title = title;
            A.notice(t().renamed);
            loadHistory();
        } catch (error) {
            A.notice(errorText(error), true);
        }
        paintThreadHead();
    };

    const confirmDelete = async all => {
        const T = t();
        if (S.run) {
            A.notice(T.deleteBusy, true);
            return false;
        }
        return Boolean(
            await window.douConfirm?.ask({
                title: all ? T.deleteAllAsk : T.deleteAsk,
                body: T.deleteBody,
                confirm: all ? T.deleteAllYes : T.deleteYes,
                cancel: T.deleteNo,
            })
        );
    };

    const deleteFailed = error => {
        if (/^busy/.test(String(error)) || errorCode(error) === 'busy') A.notice(t().deleteBusy, true);
        else A.notice(errorText(error), true);
    };

    const historyRows = () => [...N.history.querySelectorAll('.history-item')];

    const focusAfterDelete = index => {
        const rows = historyRows();
        const next = rows[Math.min(index, rows.length - 1)] || N.history.querySelector('.new-request');
        next?.focus();
        if (document.activeElement !== next) N.input.focus();
    };

    const removeConversation = async id => {
        if (!id || !(await confirmDelete(false))) return;
        const index = historyRows().findIndex(row => row.dataset.id === id);
        try {
            await invoke('agent_ask_delete', { conversationId: id });
            A.notice(t().deleted);
            if (S.conversationId === id) reset();
        } catch (error) {
            deleteFailed(error);
        }
        await loadHistory();
        focusAfterDelete(Math.max(0, index));
    };

    const removeAll = async () => {
        if (!(await confirmDelete(true))) return;
        try {
            await invoke('agent_ask_delete', { all: true });
            A.notice(t().deletedAll);
            if (S.conversationId) reset();
        } catch (error) {
            deleteFailed(error);
        }
        await loadHistory();
        focusAfterDelete(0);
    };

    const dialogOpen = () => Boolean(document.querySelector('.logout-layer, .more-menu, #place-menu'));

    const newRequest = () => {
        if (S.run) {
            A.notice(t().errors.busy, true);
            return;
        }
        reset();
    };

    const reset = () => {
        if (S.run?.runId) invoke('agent_ask_cancel', { runId: S.run.runId }).catch(() => null);
        S.run = null;
        S.view = 'home';
        S.messages = [];
        S.conversationId = null;
        S.target = null;
        S.kind = null;
        S.scope = [];
        S.popup = null;
        S.renaming = false;
        S.historyOpen = false;
        N.input.value = '';
        N.log.replaceChildren();
        paint();
        loadUnread(true);
        N.input.focus();
    };

    const accountOf = state => `${state?.cloud ?? ''}|${state?.site ?? ''}|${state?.engine?.me ?? ''}`;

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
        S.kind = null;
        S.scope = [];
        S.rooms = [];
        S.roomNames = {};
        S.unread = null;
        S.unreadError = null;
        S.unreadAt = 0;
        S.history = null;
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
            unread || !S.history ? loadHistory() : null,
        ]);
        if (connectors) S.claudeCode = connectors.code?.status?.kind || 'unknown';
        if (rooms) S.rooms = rooms;
        paint();
    };

    window.douAsk = { render, busy: () => Boolean(S.run), repaintLead: () => N.lead && paintLead() };
    setInterval(() => {
        if (document.hidden || A.current() !== 'ask' || S.run) return;
        render({ unread: false }).catch(() => null);
    }, 15000);
    document.getElementById('tab-ask').addEventListener('click', () => {
        S.unreadAt = 0;
    });
    document.addEventListener('keydown', event => {
        if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'n') {
            event.preventDefault();
            if (dialogOpen()) return;
            if (A.current() !== 'ask') A.show('ask');
            if (!S.run) reset();
        } else if (event.key === 'Escape' && S.historyOpen) {
            toggleHistory(false);
            N.historyToggle.focus();
        }
    });
})();
