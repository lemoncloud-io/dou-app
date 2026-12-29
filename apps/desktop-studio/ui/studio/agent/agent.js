(() => {
    const SHELL_COMMANDS = new Set([
        'agent_language',
        'agent_set_language',
        'studio_app_menu',
        'studio_layout',
        'studio_profile',
        'studio_profile_close',
        'studio_profile_create',
        'studio_profile_delete',
        'studio_profile_menu',
        'studio_profile_rename',
        'studio_profile_select',
        'studio_profile_show',
        'studio_profiles',
        'studio_profiles_all',
        'studio_pane_menu',
        'studio_set_expanded',
        'studio_split_set',
        'studio_window_place',
    ]);
    let profile = null;
    const scoped = (command, args) =>
        profile && !command.startsWith('plugin:') && !SHELL_COMMANDS.has(command) ? { ...args, profile } : args;
    const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, scoped(command, args));
    const $ = id => document.getElementById(id);

    const TEXT = {
        ko: {
            connectionLead: 'DoU 계정과 이 컴퓨터의 Claude 앱, Codex를 잇는다.',
            permissionsLead: 'Claude가 어느 방을 읽고 어느 방에 글을 올릴지 정한다.',
            activityLead: 'Claude가 DoU에서 한 일을 시간순으로 보여 준다.',
            notSignedIn: '로그인 전',
            guestName: '게스트',
            guestTitle: '게스트로 쓰는 중',
            guestLead: '이 컴퓨터에서만 보인다. 계정을 연결하면 폰과 같은 방이 보인다.',
            connectAccount: '계정 연결',
            connectAccountTip: "폰으로 QR 촬영 또는 알림에서 승인 — 폰에는 'DoU Agent'로 표시된다",
            accountLabel: '계정',
            thisComputer: name => '이 컴퓨터: ' + name,
            switchAccount: '계정 바꾸기',
            switchAccountTip: '다른 계정으로 바꾸기 — 폰에서 다시 승인해야 한다',
            logout: '로그아웃',
            logoutTip: '로그아웃 — 요청 기록을 지우고 게스트로 돌아간다',
            logoutSoon: '곧 쓸 수 있다',
            ready: 'Claude가 DoU를 쓸 수 있다',
            readyWhat: {
                read: '방을 읽을 수 있다. 글은 올리지 않는다.',
                write: '방을 읽고, 고른 방에는 물어본 뒤 글을 올린다.',
                full: '방을 읽고 글을 올리며, 미니앱과 화면 도구도 쓴다.',
            },
            needClaude: '앱 연결 필요',
            needClaudeWhat: '아래에서 쓰는 앱의 ‘연결하기’를 눌러야 한다.',
            needAccess: 'Claude가 아직 아무것도 볼 수 없다',
            needAccessWhat: '권한에서 Claude가 읽을 방을 정해야 한다.',
            setAccess: '권한 정하기',
            engineOff: 'DoU가 꺼져 있다',
            engineOffWhat: '잠시 뒤 다시 켜진다. 계속 꺼져 있으면 앱을 다시 실행해야 한다.',
            more: '고급 설정',
            tabConnection: '연결',
            tabPermissions: '권한',
            tabActivity: '활동',
            tabStudio: '조작',
            studioLead:
                'Claude가 MCP와 shell.sock으로 Studio를 어디까지 바꿀 수 있는지 정한다. 꺼진 조작은 거부되고 이유가 돌아간다.',
            studioAreas: '조작 허용 표',
            studioAreasHelp: '여기서는 켜고 끌 수 있다. 에이전트는 끄기만 할 수 있고 켜지는 못한다.',
            studioPeopleOnly: '사람만',
            studioPeopleOnlyWhat: 'Stage 바꾸기, 로그인, 결제 버튼 누르기',
            studioPeopleOnlyHow: '어떤 경로로도 에이전트에게 열지 않는다',
            studioDeploy: '에이전트 배포',
            studioDeployWhat: '에이전트가 mini_app_deploy로 이 프로필의 접속 키를 써서 미니앱을 배포한다',
            studioDeployHow:
                '기본은 꺼짐이다. 이 프로필에만 걸리고, 이 프로필이 만든 AWS 프로필로만 배포한다. DoU 도구로는 에이전트가 켜지 못한다. 배포 탭의 버튼은 이 스위치와 관계없이 돈다.',
            studioDeployAsk: '에이전트 배포를 켤까?',
            studioDeployAskBody:
                'Claude가 이 프로필의 접속 키로 미니앱을 공개 주소에 올릴 수 있다. Claude Code는 배포마다 다시 묻는다.',
            studioRecent: '최근 조작',
            studioNone: '아직 조작이 없다',
            studioWho: { person: '사람', agent: '에이전트', unknown: '알 수 없음' },
            studioNotYet: '아직 없음',
            studioAsk: name => `에이전트에게 ‘${name}’ 허용`,
            studioAskBody: {
                env: '에이전트가 DoU 화면에 다른 앱 소스(폴더나 URL)를 불러올 수 있다.',
                checkout: '에이전트가 결제 방식과 샌드박스를 바꿀 수 있다.',
                app: '에이전트가 앱 설정을 바꾸고 앱을 다시 불러올 수 있다.',
                theme: '에이전트가 디자인 토큰을 덮어쓰고 테마를 저장하거나 지울 수 있다.',
                input: '에이전트가 이 프로필의 DoU 화면을 스크롤하고, 누르고, 입력칸에 글을 쓰고, 키를 누를 수 있다. 입력칸에 쓰고 Enter를 누르면 내 이름으로 메시지가 나간다.',
                eval: '에이전트가 이 프로필의 DoU 화면에서 아무 스크립트나 실행할 수 있다. 이 프로필의 계정과 저장소(로그인 토큰, 볼트, 대화)를 모두 읽고 바꿀 수 있다. 로컬 웹(localhost, 127.0.0.1)을 띄운 프로필에서만 동작하지만, 소스를 바꿔도 계정은 프로필에 남으니 테스트 프로필에서만 켠다.',
            },
            studioAllow: '허용',
            studioCancel: '취소',
            studioRefused: '거부됨',
            areas: {
                screen: ['화면', 'device · zoom · screen.* · panel'],
                theme: ['테마 덮어쓰기', 'theme.*'],
                app: ['앱 설정 · 토글', 'app.<설정 키>'],
                checkout: ['결제 설정', 'checkout.mode · checkout.sandbox'],
                env: ['앱 소스', 'env.source · app_source'],
                notify: ['알림 · 테스트 푸시', 'notify.mode · studio_push'],
                net: ['네트워크', 'net.offline · net.latencyMs'],
                logs: ['로그 읽기', 'logs_tail'],
                events: ['이벤트 구독', 'studio_events'],
                shot: ['스크린샷 · 화면 읽기', 'screenshot · page_query · page_expect'],
                chat: ['앱 입력창으로 채팅', '아직 없음'],
                input: ['화면 조작 · 입력', 'page_scroll · page_click · page_type · page_key · page_navigate'],
                eval: ['페이지 스크립트 (로컬 웹만)', 'page_eval'],
            },
            signInTitle: 'DoU 계정으로 로그인',
            signInLead: '로그인하면 Claude가 내 방의 대화를 읽고, 내가 허용할 때 글을 올린다.',
            signInStart: '로그인 시작',
            signInAgain: '다른 계정으로 로그인',
            requesting: '코드를 받는 중…',
            applying: '승인됐다. 로그인하는 중…',
            waitingTitle: '폰에서 QR 촬영 또는 코드 승인',
            waitingLead:
                '폰의 DoU 앱에 “컴퓨터에서 로그인하려고 해요” 알림이 온다. 같은 코드인지 확인하고 승인을 눌러야 한다.',
            scanQr: '폰 카메라로 찍기',
            or: '또는',
            remaining: s => `승인을 기다리는 중 · ${Math.floor(s / 60)}분 ${s % 60}초 남음`,
            openApprove: 'DoU 앱에서 승인하기',
            cancel: '취소',
            pairFailed: '로그인하지 못했다.',
            noServer:
                '이 DoU 빌드에는 서버 주소가 없다. 서버 주소가 든 빌드를 설치하거나, 개발용이면 프로필 폴더에 dou.env를 넣어야 한다.',
            running: 'DoU가 켜져 있다',
            starting: 'DoU를 켜는 중…',
            stopped: 'DoU가 꺼져 있다',
            signedOut: 'DoU가 켜져 있다 · 로그인 전',
            failed: m => `DoU가 멈췄다: ${m}`,
            claude: 'Claude에서 DoU 쓰기',
            codeLead: '이 컴퓨터의 Claude Code에서 DoU를 쓴다.',
            otherApps: '다른 앱에 연결',
            otherAppsOptional: '선택 사항',
            otherAppsTip: 'Claude 앱 채팅 같은 다른 앱에서 DoU를 쓰고 싶을 때',
            desktopLead: 'Claude 앱 채팅에서 DoU를 쓴다. 연결 뒤 Claude 앱을 다시 시작해야 한다.',
            desktopTip: 'Claude 앱 채팅에서 DoU를 쓰고 싶을 때 · 연결 뒤 Claude 앱 다시 시작 필요',
            claudeCode: 'Claude Code',
            claudeDesktop: 'Claude 데스크톱',
            codex: 'Codex',
            codexLead: '이 컴퓨터의 Codex에서 DoU를 쓴다. 연결 뒤 Codex 세션을 새로 시작해야 한다.',
            codexTip: 'Codex에서 DoU를 쓰고 싶을 때 · 연결 뒤 새 Codex 세션 필요',
            codeHelp: '이 컴퓨터의 Claude Code에 DoU를 추가한다. Claude가 방을 읽고, 허용받은 뒤 글을 올린다.',
            desktopHelp: 'Claude 데스크톱 설정에 DoU를 추가한다. 추가한 뒤 Claude 데스크톱을 다시 시작해야 한다.',
            registered: '연결됨',
            notRegistered: '설치됨',
            notInstalled: '이 컴퓨터에 없음',
            different: '다른 DoU가 연결됨',
            unknown: '확인 실패',
            connect: '연결하기',
            disconnect: '연결 끊기',
            copyCommand: '명령 복사',
            copied: '복사했다.',
            engineDown: 'DoU가 켜지면 볼 수 있다.',
            accessTitle: 'Claude가 할 수 있는 일',
            accessHelp: '끔이면 Claude는 DoU를 전혀 볼 수 없다. 넓히면 확인 창이 한 번 더 뜬다.',
            access: {
                off: '끔 — Claude가 DoU를 전혀 보지 않는다',
                read: '읽기만 — 방과 메시지를 읽는다',
                write: '올리기까지 — 고른 방에 글을 올린다. 올릴 때마다 묻는다',
                full: '모두 — 미니앱과 DoU 창 도구까지 쓴다',
            },
            readRooms: 'Claude가 읽을 수 있는 방',
            readRoomsHelp: 'Claude가 대화를 읽을 수 있는 방이다. 읽기만 하고 글은 올리지 않는다.',
            everyRoom: '모든 방 · 새로 들어간 방도 포함',
            pickedRooms: '고른 방만',
            writeRooms: 'Claude가 글을 올릴 수 있는 방',
            writeRoomsHelp: '여기 있는 방에만 Claude가 글을 올릴 수 있다. 그래도 올릴 때마다 채팅에서 먼저 묻는다.',
            noRooms: '방이 없다.',
            roomsNeedEngine: 'DoU에 로그인하고 읽기를 켜면 방 목록이 보인다.',
            speed: '올리기 횟수 제한',
            speedHelp: 'Claude가 너무 자주 올리지 않게 막는다.',
            perMinute: '1분에',
            perHour: '1시간에',
            times: '번',
            save: '저장',
            revert: '되돌리기',
            saved: '저장했다.',
            filters: { all: '전체', read: '읽음', post: '올림', screen: '화면', other: '기타' },
            badges: { read: '읽음', post: '올림', screen: '화면', other: '요청' },
            noActivity: '아직 기록이 없다. Claude가 DoU를 쓰면 여기에 시간순으로 쌓인다.',
            activityMore: '더 보기',
            activityDelete: '지우기',
            activityDeleteTip: '이 활동 기록 지우기',
            activityDeleteAll: '모두 지우기',
            activityDeleteAllTip: '활동 기록 모두 지우기',
            activityDeleteAsk: '활동 기록 삭제',
            activityDeleteAllAsk: '활동 기록 모두 삭제',
            activityDeleteBody: 'DoU의 글과 방은 그대로 있다. 지운 기록은 되돌릴 수 없다.',
            activityDeleteYes: '지우기',
            activityDeleteNo: '취소',
            activityDeleted: '활동 기록을 지웠다.',
            activityDeleteUpdate: 'dou를 업데이트하면 활동 기록을 지울 수 있다.',
            activityNote: 'DoU를 다시 켜면 기록이 지워진다. 메시지 내용은 남기지 않는다.',
            blocked: code =>
                '막힘 · ' +
                ({
                    not_allowed: '허용하지 않은 방이다',
                    tier_read_only: '읽기만 허용되어 있다',
                    rate_limited: '올리기 횟수 제한에 걸렸다',
                    bad_params: '요청이 잘못됐다',
                    shell_unavailable: 'DoU 앱이 꺼져 있었다',
                    shell_timeout: 'DoU 앱이 답하지 않았다',
                }[code] || code),
            aRoom: '어느 방',
            say: {
                rooms_list: () => '방 목록을 봤다',
                clouds_list: () => '서버 목록을 봤다',
                messages_read: r => `${r}의 메시지를 읽었다`,
                thread_read: r => `${r}의 스레드를 읽었다`,
                messages_search: () => '메시지를 검색했다',
                room_members: r => `${r}의 멤버를 봤다`,
                unread_digest: () => '안 읽은 소식을 확인했다',
                events_list: () => '새 소식을 확인했다',
                events_wait: () => '새 소식을 기다렸다',
                message_send: r => `${r}에 글을 올렸다`,
                thread_reply: r => `${r}의 스레드에 답했다`,
                mention_send: r => `${r}에서 멘션을 보냈다`,
                image_send: r => `${r}에 이미지를 올렸다`,
                reaction_set: r => `${r}에 반응을 남겼다`,
                settings_get: () => '허용받은 범위를 확인했다',
                settings_update: () => '허용 범위 변경을 요청했다',
                screenshot: () => 'DoU 창을 캡처했다',
                app_reload: () => 'DoU 창을 새로 고쳤다',
                app_source: () => 'DoU 창의 주소를 확인했다',
                logs_tail: () => 'DoU 기록을 읽었다',
                mini_app_open: () => '미니앱을 열었다',
                mini_app_list: () => '열린 미니앱을 봤다',
                mini_app_close: () => '미니앱을 닫았다',
                socket_events: () => '소켓 이벤트를 읽었다',
                studio_get: () => 'Studio 상태를 봤다',
                studio_events: () => 'Studio 이벤트를 읽었다',
                studio_set: () => 'Studio 설정을 바꿨다',
                studio_push: () => '테스트 푸시를 보냈다',
            },
        },
        en: {
            connectionLead: 'Links your DoU account with the Claude apps and Codex on this computer.',
            permissionsLead: 'Choose which rooms Claude may read and which it may post in.',
            activityLead: 'What Claude did in DoU, newest first.',
            notSignedIn: 'Not signed in',
            guestName: 'Guest',
            guestTitle: 'Using DoU as a guest',
            guestLead: 'Only this computer sees it. Connect your account to see the same rooms as on your phone.',
            connectAccount: 'Connect account',
            connectAccountTip: "Scan the QR with your phone or approve the notice — your phone shows it as 'DoU Agent'",
            accountLabel: 'Account',
            thisComputer: name => 'This computer: ' + name,
            switchAccount: 'Switch account',
            switchAccountTip: 'Change to another account — approve again on your phone',
            logout: 'Log out',
            logoutTip: 'Log out — clears the request history and goes back to the guest',
            logoutSoon: 'Coming soon',
            ready: 'Claude can use DoU',
            readyWhat: {
                read: 'It reads your rooms and never posts.',
                write: 'It reads your rooms and posts in the ones you picked, after asking.',
                full: 'It reads, posts, and also uses mini apps and window tools.',
            },
            needClaude: 'Connect an app',
            needClaudeWhat: 'Press Connect next to the app you use.',
            needAccess: 'Claude cannot see anything yet',
            needAccessWhat: 'Choose the rooms Claude may read in Permissions.',
            setAccess: 'Set permissions',
            engineOff: 'DoU is off',
            engineOffWhat: 'It restarts shortly. If it stays off, open the app again.',
            more: 'Advanced',
            tabConnection: 'Connection',
            tabPermissions: 'Permissions',
            tabActivity: 'Activity',
            tabStudio: 'Controls',
            studioLead:
                'Choose how far Claude may change the Studio through MCP and shell.sock. A control that is off is refused with the reason.',
            studioAreas: 'Allowed controls',
            studioAreasHelp: 'You can turn these on and off here. An agent may only turn one off, never on.',
            studioPeopleOnly: 'People only',
            studioPeopleOnlyWhat: 'Changing the stage, signing in, pressing a checkout button',
            studioPeopleOnlyHow: 'Never opened to an agent by any path',
            studioDeploy: 'Agent deploys',
            studioDeployWhat: "An agent deploys mini-apps with mini_app_deploy, using this profile's access key",
            studioDeployHow:
                "Off by default, for this profile only, and only with an AWS profile this DoU profile wrote. No DoU tool lets an agent turn it on. The Deploy tab's button works whatever this switch says.",
            studioDeployAsk: 'Turn agent deploys on?',
            studioDeployAskBody:
                "Claude can publish mini-apps to a public address with this profile's access key. Claude Code still asks before each deploy.",
            studioRecent: 'Recent changes',
            studioNone: 'No changes yet',
            studioWho: { person: 'person', agent: 'agent', unknown: 'unknown' },
            studioNotYet: 'not yet',
            studioAsk: name => `Allow the agent ‘${name}’?`,
            studioAskBody: {
                env: 'The agent can load another app source (a folder or a URL) into the DoU view.',
                checkout: 'The agent can change the checkout mode and the sandbox.',
                app: 'The agent can change app settings and reload the app.',
                theme: 'The agent can override design tokens and save or remove themes.',
                input: "The agent can scroll, click, type into fields and press keys in this profile's DoU page. Typing and pressing Enter sends a message as you.",
                eval: "The agent can run any script in this profile's DoU page. It can read and change everything this profile's account and storage hold: sign-in tokens, the vault and conversations. It works only on a profile showing a local web (localhost or 127.0.0.1), but the account stays with the profile when its source changes, so turn it on for a test profile only.",
            },
            studioAllow: 'Allow',
            studioCancel: 'Cancel',
            studioRefused: 'refused',
            areas: {
                screen: ['Screen', 'device · zoom · screen.* · panel'],
                theme: ['Theme overrides', 'theme.*'],
                app: ['App settings and toggles', 'app.<config key>'],
                checkout: ['Checkout settings', 'checkout.mode · checkout.sandbox'],
                env: ['App source', 'env.source · app_source'],
                notify: ['Notifications and test push', 'notify.mode · studio_push'],
                net: ['Network', 'net.offline · net.latencyMs'],
                logs: ['Read logs', 'logs_tail'],
                events: ['Follow events', 'studio_events'],
                shot: ['Screenshots and page reading', 'screenshot · page_query · page_expect'],
                chat: ['Chat through the app composer', 'not yet'],
                input: ['Page input', 'page_scroll · page_click · page_type · page_key · page_navigate'],
                eval: ['Page script (local web only)', 'page_eval'],
            },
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
            openApprove: 'Approve in the DoU app',
            cancel: 'Cancel',
            pairFailed: 'Sign-in did not finish.',
            noServer:
                'This DoU build has no server address. Install a build that has one, or for development put a dou.env in the profile folder.',
            running: 'DoU is on',
            starting: 'Starting DoU…',
            stopped: 'DoU is off',
            signedOut: 'DoU is on · not signed in',
            failed: m => `DoU stopped: ${m}`,
            claude: 'Use DoU in Claude',
            codeLead: 'Use DoU in Claude Code on this computer.',
            otherApps: 'Connect other apps',
            otherAppsOptional: 'Optional',
            otherAppsTip: 'When you want DoU in another app, such as the Claude app chat',
            desktopLead: 'Use DoU in the Claude app chat. Restart the Claude app after connecting.',
            desktopTip: 'When you want DoU in the Claude app chat · restart the Claude app after connecting',
            claudeCode: 'Claude Code',
            claudeDesktop: 'Claude Desktop',
            codex: 'Codex',
            codexLead: 'Use DoU in Codex on this computer. Start a new Codex session after connecting.',
            codexTip: 'When you want DoU in Codex · start a new Codex session after connecting',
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
                off: 'Off — Claude does not see DoU at all',
                read: 'Read only — rooms and messages',
                write: 'Read and post — posts in the rooms you pick, asking each time',
                full: 'Everything — also mini apps and DoU window tools',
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
            activityMore: 'More',
            activityDelete: 'Delete',
            activityDeleteTip: 'Delete this activity entry',
            activityDeleteAll: 'Delete all',
            activityDeleteAllTip: 'Delete all activity',
            activityDeleteAsk: 'Delete this activity entry?',
            activityDeleteAllAsk: 'Delete all activity?',
            activityDeleteBody: 'Messages and rooms in DoU stay. Deleted entries cannot be brought back.',
            activityDeleteYes: 'Delete',
            activityDeleteNo: 'Cancel',
            activityDeleted: 'Activity deleted.',
            activityDeleteUpdate: 'Update dou to delete activity.',
            activityNote: 'Cleared when DoU restarts. Message text is not kept.',
            blocked: code =>
                'blocked · ' +
                ({
                    not_allowed: 'that room is not allowed',
                    tier_read_only: 'only reading is allowed',
                    rate_limited: 'over the posting limit',
                    bad_params: 'the request was wrong',
                    shell_unavailable: 'the DoU app was closed',
                    shell_timeout: 'the DoU app did not answer',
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
                image_send: r => `Sent images in ${r}`,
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
                socket_events: () => 'Read the socket events',
                studio_get: () => 'Looked at the Studio state',
                studio_events: () => 'Read the Studio events',
                studio_set: () => 'Changed a Studio setting',
                studio_push: () => 'Sent a test push',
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
    const pageHead = (title, lead) => [el('h1', { class: 'page-title' }, title), el('p', { class: 'lead' }, lead)];
    const optionText = text => {
        const [head, ...rest] = text.split(' — ');
        return el(
            'span',
            { class: 'text' },
            el('strong', {}, head),
            rest.length ? el('span', {}, rest.join(' — ')) : null
        );
    };
    const ICON = {
        ok: 'M7 12.5l3.2 3L17 9',
        warn: 'M12 8v5M12 16.5v.5',
    };
    const statusIcon = kind => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        const circle = document.createElementNS(svg.namespaceURI, 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '10');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', ICON[kind === 'ok' ? 'ok' : 'warn']);
        svg.append(circle, path);
        return svg;
    };

    const tip = $('tip');
    let tipAnchor = null;
    const placeTip = () => {
        if (!tipAnchor) return;
        const margin = 8;
        const box = tipAnchor.getBoundingClientRect();
        const width = tip.offsetWidth;
        const height = tip.offsetHeight;
        if (tipAnchor.dataset.tipSide === 'right' && box.right + 8 + width <= innerWidth - margin) {
            tip.style.left = box.right + 8 + 'px';
            tip.style.top =
                Math.max(margin, Math.min(box.top + box.height / 2 - height / 2, innerHeight - height - margin)) + 'px';
            tip.dataset.side = 'right';
            return;
        }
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

    const tabs = ['connection', 'permissions', 'studio', 'activity'];
    let current = 'connection';
    let editing = false;
    let root = null;

    const mounted = () => Boolean(root?.isConnected) && document.documentElement.dataset.expanded === 'true';

    const applyLanguage = resolved => {
        lang = TEXT[resolved] ? resolved : systemLang;
        t = TEXT[lang];
        editing = false;
        if (!root) return;
        $('tab-connection-label').textContent = t.tabConnection;
        $('tab-permissions-label').textContent = t.tabPermissions;
        $('tab-activity-label').textContent = t.tabActivity;
        $('tab-studio-label').textContent = t.tabStudio;
    };

    let focusNext = null;
    const show = (name, options = {}) => {
        current = name;
        focusNext = options.focus || null;
        if (!mounted()) return;
        for (const tab of tabs) {
            $('tab-' + tab).setAttribute('aria-selected', String(tab === name));
            $('panel-' + tab).hidden = tab !== name;
        }
        render();
    };

    let roomsCache = [];
    const loadRooms = async state => {
        if (state.engine.kind !== 'running') return [];
        const asked = profile;
        const rooms = await invoke('agent_rooms').catch(() => roomsCache);
        if (asked !== profile) return roomsCache;
        roomsCache = rooms;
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

    const accountActions = {
        confirm: kind => window.douLogout?.open(kind),
        engineLogout: false,
        startPairing: () => invoke('agent_pair_start').catch(fail).then(render),
        canLogout: () => accountActions.engineLogout && typeof accountActions.confirm === 'function',
        switchAccount: () =>
            accountActions.canLogout() ? accountActions.confirm('switch') : accountActions.startPairing(),
        logout: () => (accountActions.canLogout() ? accountActions.confirm('logout') : undefined),
    };
    let logoutProbe = null;
    const probeLogout = connected => {
        if (!connected) {
            logoutProbe = null;
            accountActions.engineLogout = false;
            return Promise.resolve(false);
        }
        const asked = profile;
        logoutProbe ??= invoke('agent_logout_available')
            .catch(() => false)
            .then(known => {
                if (asked === profile) accountActions.engineLogout = known === true;
                return accountActions.engineLogout;
            });
        return logoutProbe;
    };

    const withTip = (node, tip) => {
        node.setAttribute('data-tip', tip);
        node.setAttribute('aria-description', tip);
        return node;
    };

    const accountCard = state => {
        const guest = state.guest;
        const name = guest ? t.guestName : String(state.engine.me ?? '');
        const details = [state.engine.email, state.engine.device ? t.thisComputer(state.engine.device) : null]
            .filter(Boolean)
            .join(' · ');
        const actions = guest
            ? [
                  withTip(
                      button(t.connectAccount, accountActions.switchAccount, true, !state.connected),
                      t.connectAccountTip
                  ),
              ]
            : [
                  withTip(
                      button(t.switchAccount, accountActions.switchAccount, false, !state.connected),
                      t.switchAccountTip
                  ),
                  withTip(
                      button(t.logout, accountActions.logout, false, !accountActions.canLogout()),
                      accountActions.canLogout() ? t.logoutTip : t.logoutSoon
                  ),
              ];
        return el(
            'div',
            { class: 'card account' + (guest ? ' guest' : '') },
            el(
                'div',
                { class: 'item' },
                el('span', { class: 'avatar', 'aria-hidden': 'true' }, name.trim().charAt(0) || 'D'),
                el(
                    'div',
                    { class: 'grow' },
                    el('div', { class: 'name' }, guest ? t.guestTitle : name),
                    el('span', { class: 'desc' }, guest ? t.guestLead : details)
                ),
                ...actions
            )
        );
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

    const setCount = entries => {
        const box = $('tab-activity-count');
        box.textContent = String(entries.length);
        box.hidden = entries.length === 0;
    };

    const renderMe = state => {
        const name = !state.signedIn ? t.notSignedIn : state.guest ? t.guestName : String(state.engine.me ?? '');
        const line = engineLine(state.engine, state.connected);
        line.className = line.className.replace('badge', 'state');
        swap($('me'), [
            el('span', { class: 'avatar', 'aria-hidden': 'true' }, state.signedIn ? name.trim().charAt(0) || 'D' : 'D'),
            el('div', { class: 'who' }, el('strong', {}, name), line),
        ]);
        window.douPlace?.sync(state);
    };

    const statusCard = (state, info, settings) => {
        let kind = 'ok';
        let title = t.ready;
        let what = t.readyWhat[settings?.tier] || '';
        let action = null;
        if (!state.connected || state.engine.kind === 'failed') {
            kind = 'bad';
            title = t.engineOff;
            what = t.engineOffWhat;
        } else if (
            !info ||
            ![info.code, info.desktop, info.codex].some(client => client.status.kind === 'registered')
        ) {
            kind = 'warn';
            title = t.needClaude;
            what = t.needClaudeWhat;
        } else if (!settings || settings.tier === 'off') {
            kind = 'warn';
            title = t.needAccess;
            what = t.needAccessWhat;
            action = button(t.setAccess, () => show('permissions'), true);
        }
        $('tab-connection-dot').hidden = kind === 'ok';
        return el(
            'div',
            { class: 'status ' + kind, role: 'status' },
            statusIcon(kind),
            el('div', { class: 'grow' }, el('strong', {}, title), el('span', {}, what)),
            action
        );
    };

    const statusText = kind =>
        ({
            registered: t.registered,
            'not-registered': t.notRegistered,
            'not-installed': t.notInstalled,
            different: t.different,
        })[kind] || t.unknown;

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
            { class: 'item' },
            el(
                'div',
                { class: 'grow' },
                el('div', { class: 'name' }, name, help(helpText)),
                badge(statusText(kind), { registered: 'ok', different: 'warn', unknown: 'warn' }[kind] || '')
            ),
            kind === 'not-registered' ? button(t.connect, act('agent_connect'), true) : null,
            kind === 'registered' || kind === 'different' ? button(t.disconnect, act('agent_disconnect')) : null,
            extra
        );
    };

    let otherAppsOpen = null;

    const claudeUse = info => {
        if (!info) return [el('p', { class: 'empty' }, t.engineDown)];
        const code = info.code.status.kind;
        const copy =
            code === 'not-installed'
                ? button(t.copyCommand, () =>
                      navigator.clipboard
                          .writeText(info.code.command)
                          .then(() => notice(t.copied))
                          .catch(fail)
                  )
                : null;
        const codeRow = clientRow(t.claudeCode, t.codeHelp, 'code', info.code.status, copy);
        codeRow.classList.add('client-main');
        codeRow.querySelector('.grow')?.append(el('span', { class: 'desc' }, t.codeLead));
        const on = client => client.status.kind === 'registered' || client.status.kind === 'different';
        const open = otherAppsOpen ?? (on(info.desktop) || on(info.codex));
        const toggle = el(
            'button',
            {
                type: 'button',
                class: 'other-apps',
                'aria-expanded': String(open),
                'aria-controls': 'other-apps',
                onclick: () => {
                    otherAppsOpen = toggle.getAttribute('aria-expanded') !== 'true';
                    toggle.setAttribute('aria-expanded', String(otherAppsOpen));
                    toggle.querySelector('.other-apps-mark').textContent = otherAppsOpen ? '▾' : '›';
                    list.hidden = !otherAppsOpen;
                },
            },
            el('span', { class: 'other-apps-mark', 'aria-hidden': 'true' }, open ? '▾' : '›'),
            t.otherApps,
            el('span', { class: 'desc' }, t.otherAppsOptional)
        );
        toggle.dataset.tip = t.otherAppsTip;
        const desktopRow = clientRow(t.claudeDesktop, t.desktopTip, 'desktop', info.desktop.status, null);
        desktopRow.querySelector('.grow')?.append(el('span', { class: 'desc' }, t.desktopLead));
        const codexRow = clientRow(t.codex, t.codexTip, 'codex', info.codex.status, null);
        codexRow.querySelector('.grow')?.append(el('span', { class: 'desc' }, t.codexLead));
        const list = el(
            'div',
            { class: 'card other-apps-list', id: 'other-apps', hidden: !open },
            desktopRow,
            codexRow
        );
        return [el('div', { class: 'card' }, codeRow), toggle, list];
    };

    const renderConnection = async () => {
        const panel = $('panel-connection');
        const state = await invoke('agent_state');
        renderMe(state);
        const nodes = [...pageHead(t.tabConnection, t.connectionLead)];
        const account = state.signedIn && !state.guest;
        if (state.signedIn && state.pairing.kind === 'idle') {
            if (account) await probeLogout(state.connected);
            nodes.push(heading(t.accountLabel), accountCard(state));
        }
        if (!state.signedIn || state.pairing.kind !== 'idle') {
            $('tab-connection-dot').hidden = false;
            nodes.push(signInCard(state, account));
            if (!state.signedIn) {
                nodes.push(el('p', { class: 'row engine' }, engineLine(state.engine, state.connected)));
            }
        }
        let info = null;
        if (state.connected) {
            const [connectors, settings, entries] = await Promise.all([
                invoke('agent_connectors'),
                state.signedIn ? invoke('agent_settings_get').catch(() => null) : null,
                invoke('agent_activity').catch(() => null),
            ]);
            info = connectors;
            if (entries) setCount(entries);
            if (state.signedIn && state.pairing.kind === 'idle') nodes.push(statusCard(state, info, settings));
        } else if (state.signedIn) {
            nodes.push(statusCard(state, null, null));
        }
        nodes.push(heading(t.claude), ...claudeUse(info));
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
        if (editing) {
            applyFocus(panel);
            return;
        }
        const state = await invoke('agent_state');
        renderMe(state);
        if (!state.connected) {
            swap(panel, [...pageHead(t.tabPermissions, t.permissionsLead), el('p', { class: 'empty' }, t.engineDown)]);
            return;
        }
        const [settings, rooms] = await Promise.all([invoke('agent_settings_get'), loadRooms(state)]);
        editing = true;
        const allow = settings.allowRooms || [];
        const write = settings.writeRooms || [];

        const access = el('div', { class: 'card' });
        for (const tier of ['off', 'read', 'write', 'full']) {
            access.append(
                el(
                    'label',
                    { class: 'option' },
                    el('input', { type: 'radio', name: 'access', value: tier, checked: settings.tier === tier }),
                    optionText(t.access[tier])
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
                { class: 'card' },
                el('label', { class: 'option' }, everyWrite, optionText(t.everyRoom)),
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
            ...pageHead(t.tabPermissions, t.permissionsLead),
            heading(t.accessTitle, t.accessHelp),
            access,
            heading(t.readRooms, t.readRoomsHelp),
            el(
                'div',
                { class: 'card' },
                el('label', { class: 'option' }, everyRead, optionText(t.everyRoom)),
                el('label', { class: 'option' }, pickedRead, optionText(t.pickedRooms)),
                readBox
            ),
            writeSection,
            el(
                'details',
                { class: 'more' },
                el('summary', {}, t.more),
                heading(t.speed, t.speedHelp),
                el(
                    'div',
                    { class: 'card limits' },
                    el('span', {}, t.perMinute),
                    perMinute,
                    el('span', {}, t.times),
                    el('span', { class: 'gap' }, t.perHour),
                    perHour,
                    el('span', {}, t.times)
                )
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
        applyFocus(panel);
    };

    const applyFocus = panel => {
        const focus = focusNext;
        focusNext = null;
        if (!focus) return;
        let target = null;
        if (focus.scope === 'write') {
            const tier = panel.querySelector('input[name="access"]:checked')?.value;
            if (tier !== 'write' && tier !== 'full') {
                target = panel.querySelector('input[name="access"][value="write"]');
            } else {
                target =
                    (focus.roomId &&
                        panel.querySelector(`input[name="write-room"][value="${CSS.escape(focus.roomId)}"]`)) ||
                    panel.querySelector('input[name="write-every"]');
            }
        } else {
            const picked = panel.querySelector('input[name="read-scope"][value="picked"]');
            const room =
                focus.roomId && panel.querySelector(`input[name="read-room"][value="${CSS.escape(focus.roomId)}"]`);
            if (room && room.disabled) target = picked;
            else target = room || picked;
        }
        if (!target) return;
        const label = target.closest('label') || target;
        label.classList.add('spotlight');
        label.scrollIntoView({ block: 'center' });
        target.focus();
        setTimeout(() => label.classList.remove('spotlight'), 2400);
    };

    let filter = 'all';
    const time = at => new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const sentence = entry => {
        const say = t.say[entry.tool];
        return say ? say(entry.room ? `‘${roomTitle(entry.room)}’` : t.aRoom) : entry.tool;
    };
    const deleteActivity = async ids => {
        const all = !ids;
        const yes = await window.douConfirm?.ask({
            title: all ? t.activityDeleteAllAsk : t.activityDeleteAsk,
            body: t.activityDeleteBody,
            confirm: all ? t.activityDeleteAll : t.activityDeleteYes,
            cancel: t.activityDeleteNo,
        });
        if (!yes) return;
        try {
            await invoke('agent_activity_delete', all ? { all: true } : { ids });
            notice(t.activityDeleted);
        } catch (error) {
            if (/update_needed/.test(String(error))) notice(t.activityDeleteUpdate, true);
            else fail(error);
        }
        render();
    };

    const STUDIO_AREAS = [
        'screen',
        'net',
        'notify',
        'logs',
        'events',
        'shot',
        'theme',
        'app',
        'checkout',
        'env',
        'input',
        'eval',
        'chat',
    ];
    const studioSwitch = (label, on, flip, disabled = false) =>
        el('button', {
            type: 'button',
            role: 'switch',
            class: 'switch',
            'aria-label': label,
            'aria-checked': String(on),
            disabled,
            onclick: flip,
        });
    const flipArea = async (area, name, on) => {
        if (!on && t.studioAskBody[area]) {
            const yes = await window.douConfirm?.ask({
                title: t.studioAsk(name),
                body: t.studioAskBody[area],
                confirm: t.studioAllow,
                cancel: t.studioCancel,
            });
            if (!yes) return;
        }
        invoke('studio_perms_set', { area, allowed: !on })
            .then(render)
            .catch(error => fail(error?.message || error));
    };
    const flipDeploy = async on => {
        if (!on) {
            const yes = await window.douConfirm?.ask({
                title: t.studioDeployAsk,
                body: t.studioDeployAskBody,
                confirm: t.studioAllow,
                cancel: t.studioCancel,
            });
            if (!yes) return;
        }
        invoke('agent_mini_app', { method: 'dou/mini-app/agent-deploy', params: { on: !on } })
            .then(render)
            .catch(error => fail(error?.message || error));
    };
    const renderStudio = async () => {
        const panel = $('panel-studio');
        const [view, page, deploy] = await Promise.all([
            invoke('studio_get'),
            invoke('studio_events', { cursor: 0 }).catch(() => ({ events: [] })),
            invoke('agent_mini_app', { method: 'dou/mini-app/agent-deploy', params: {} }).catch(() => null),
        ]);
        const perms = view?.state?.perms || {};
        const rows = STUDIO_AREAS.map(area => {
            const [name, api] = t.areas[area];
            const ready = area !== 'chat';
            const on = ready && perms[area] === true;
            return el(
                'div',
                { class: 'item' },
                el(
                    'div',
                    { class: 'grow' },
                    el('span', { class: 'name' }, name, ready ? null : badge(t.studioNotYet)),
                    el('code', { class: 'desc' }, api)
                ),
                studioSwitch(name, on, () => flipArea(area, name, on), !ready)
            );
        });
        const recent = page.events
            .filter(entry => entry.kind === 'changed' || entry.kind === 'error')
            .slice(-10)
            .reverse();
        swap(panel, [
            ...pageHead(t.tabStudio, t.studioLead),
            heading(t.studioAreas, t.studioAreasHelp),
            el('div', { class: 'card' }, rows),
            el(
                'div',
                { class: 'card' },
                el(
                    'div',
                    { class: 'item' },
                    el(
                        'div',
                        { class: 'grow' },
                        el('span', { class: 'name' }, t.studioPeopleOnlyWhat),
                        el('span', { class: 'desc' }, t.studioPeopleOnlyHow)
                    ),
                    badge(t.studioPeopleOnly, 'warn')
                )
            ),
            deploy
                ? el(
                      'div',
                      { class: 'card' },
                      el(
                          'div',
                          { class: 'item' },
                          el(
                              'div',
                              { class: 'grow' },
                              el('span', { class: 'name' }, t.studioDeploy),
                              el('span', { class: 'desc' }, t.studioDeployWhat),
                              el('span', { class: 'desc' }, t.studioDeployHow)
                          ),
                          studioSwitch(t.studioDeploy, deploy.on === true, () => flipDeploy(deploy.on === true))
                      )
                  )
                : null,
            heading(t.studioRecent),
            recent.length === 0
                ? el('p', { class: 'empty' }, t.studioNone)
                : el(
                      'ul',
                      { class: 'card log-list' },
                      recent.map(entry => {
                          const data = entry.data || {};
                          const who = data.origin || 'unknown';
                          return el(
                              'li',
                              {},
                              el('span', { class: 'at' }, time(entry.at)),
                              badge(t.studioWho[who] || who, who === 'agent' ? 'kind-screen' : 'kind-read'),
                              el(
                                  'code',
                                  { class: 'what' },
                                  `${data.key ?? ''} ${data.value === undefined ? '' : JSON.stringify(data.value)}`
                              ),
                              entry.kind === 'error' ? badge(t.studioRefused, 'bad') : null
                          );
                      })
                  ),
        ]);
    };

    const renderActivity = async () => {
        const panel = $('panel-activity');
        const state = await invoke('agent_state');
        renderMe(state);
        if (!state.connected) {
            swap(panel, [...pageHead(t.tabActivity, t.activityLead), el('p', { class: 'empty' }, t.engineDown)]);
            return;
        }
        const [entries] = await Promise.all([invoke('agent_activity'), roomsCache.length ? null : loadRooms(state)]);
        const filters = el('div', { class: 'filters segmented', role: 'group' });
        for (const key of ['all', 'read', 'post', 'screen', 'other']) {
            filters.append(
                el(
                    'button',
                    {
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
        setCount(entries);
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
                    ),
                    entry.id
                        ? window.douConfirm?.moreButton(t.activityMore, [
                              {
                                  label: t.activityDelete,
                                  tip: t.activityDeleteTip,
                                  danger: true,
                                  run: () => deleteActivity([String(entry.id)]),
                              },
                          ]) || null
                        : null
                )
            );
        }
        const canDelete = entries.some(entry => entry.id);
        const deleteAll = canDelete ? button(t.activityDeleteAll, () => deleteActivity(null)) : null;
        if (deleteAll) {
            deleteAll.classList.add('quiet');
            deleteAll.dataset.tip = t.activityDeleteAllTip;
        }
        swap(panel, [
            ...pageHead(t.tabActivity, t.activityLead),
            el('div', { class: 'activity-bar' }, filters, deleteAll),
            shown.length ? el('div', { class: 'card list' }, list) : el('p', { class: 'empty' }, t.noActivity),
            el('p', { class: 'muted note' }, t.activityNote),
        ]);
    };

    const render = () => {
        if (!mounted()) return Promise.resolve();
        const run =
            current === 'connection'
                ? renderConnection
                : current === 'permissions'
                  ? renderPermissions
                  : current === 'studio'
                    ? renderStudio
                    : renderActivity;
        return run().catch(fail);
    };

    const tabIcon = paths => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        for (const d of paths) {
            const path = document.createElementNS(svg.namespaceURI, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    };
    const ICONS = {
        connection: ['M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1', 'M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'],
        permissions: [
            'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z',
            'M8 11V7a4 4 0 0 1 8 0v4',
        ],
        activity: ['M3 12h4l3 8 4-16 3 8h4'],
        studio: [
            'M4 6h10',
            'M18 6h2',
            'M4 12h4',
            'M12 12h8',
            'M4 18h12',
            'M20 18h0',
            'M16 4v4',
            'M10 10v4',
            'M18 16v4',
        ],
    };
    const build = () => {
        const tabButton = name =>
            el(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    id: 'tab-' + name,
                    'aria-controls': 'panel-' + name,
                    'aria-selected': String(name === current),
                    onclick: () => show(name),
                },
                tabIcon(ICONS[name]),
                el('span', { class: 'label', id: 'tab-' + name + '-label' }),
                name === 'connection' ? el('span', { class: 'dot', id: 'tab-connection-dot', hidden: true }) : null,
                name === 'activity' ? el('span', { class: 'count', id: 'tab-activity-count', hidden: true }) : null
            );
        return el(
            'div',
            { class: 'agent' },
            el(
                'div',
                { class: 'agent-head' },
                el('div', { class: 'me', id: 'me' }),
                el('div', { class: 'place', id: 'place' })
            ),
            el('div', { class: 'agent-tabs', role: 'tablist', 'aria-orientation': 'horizontal' }, tabs.map(tabButton)),
            tabs.map(name =>
                el('section', {
                    id: 'panel-' + name,
                    role: 'tabpanel',
                    'aria-labelledby': 'tab-' + name,
                    hidden: name !== current,
                })
            )
        );
    };

    const internals = window.__TAURI_INTERNALS__;
    const listen = (event, handler) =>
        invoke('plugin:event|listen', {
            event,
            target: { kind: 'Any' },
            handler: internals.transformCallback(handler),
        });

    let ready = null;
    const loadLanguage = () =>
        (ready ??= invoke('agent_language')
            .then(({ lang: resolved }) => applyLanguage(resolved))
            .catch(() => applyLanguage(systemLang)));

    const mount = async container => {
        root ??= build();
        container.replaceChildren(root);
        await loadLanguage();
        applyLanguage(lang);
        window.douPlace?.repaint();
        show(current);
    };

    window.douAgent = {
        invoke,
        el,
        button,
        badge,
        help,
        notice,
        fail,
        show,
        renderMe,
        engineLine,
        mount,
        setLanguage: resolved => {
            applyLanguage(resolved);
            render();
            window.douPlace?.repaint();
        },
        lang: () => lang,
        current: () => current,
        profile: () => profile,
        setProfile: id => {
            const next = id || null;
            if (next === profile) return false;
            profile = next;
            roomsCache = [];
            logoutProbe = null;
            return true;
        },
    };

    const refreshMe = () => {
        const asked = profile;
        invoke('agent_state')
            .then(state => asked === profile && mounted() && renderMe(state))
            .catch(() => null);
    };

    listen('agent-state', () => {
        if (current === 'connection') render();
        else if (mounted()) refreshMe();
    }).catch(fail);
    listen('studio-changed', () => {
        if (current === 'studio') render();
    }).catch(fail);
    setInterval(() => {
        if (document.hidden || !mounted()) return;
        if (document.querySelector('.more-menu, .logout-layer')) return;
        if (current === 'activity' || current === 'connection') render();
    }, 3000);
})();
