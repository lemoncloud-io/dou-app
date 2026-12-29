const internals = window.__TAURI_INTERNALS__;
const theme = window.douStudioTheme;
const agent = window.douAgent;
const invoke = agent.invoke;
const listen = (event, handler) =>
    invoke('plugin:event|listen', {
        event,
        target: { kind: 'Any' },
        handler: internals.transformCallback(handler),
    });
const $ = id => document.getElementById(id);
const el = agent.el;

const mac = /Mac/i.test(navigator.platform || navigator.userAgent);
const shortcut = mac ? '⌘⇧A' : 'Ctrl+Shift+A';

const TEXT = {
    ko: {
        tabs: {
            'mini-app': '미니앱',
            permissions: '권한',
            keys: '키',
            deploy: '배포',
            register: '등록',
            screen: '화면',
            theme: '테마',
            app: '앱 설정',
            env: '환경',
            notify: '알림',
            net: '네트워크',
            logs: '로그',
            agent: '에이전트',
            profiles: '프로필',
        },
        panel: `Studio 패널 (${shortcut})`,
        close: 'Studio 닫기',
        switchApp: '앱 바꾸기',
        profiles: '프로필',
        unread: count => `안 읽음 ${count}건`,
        local: 'local',
        localSource: '로컬 웹, 이번 실행 동안만',
        focusedProfile: '포커스',
        onScreen: '화면에 있음',
        split: '패널 배치',
        presets: {
            single: '하나',
            halves: '좌우 반반',
            stacked: '위아래',
            'two-one': '왼쪽 넓게 2:1',
            thirds: '3열',
            grid: '2×2',
        },
        presetNeeds: count => `프로필이 ${count}개 있어야 한다`,
        placement: '창 배치 (Studio가 앞에 있을 때 ⌃⌥←·⌃⌥→·⌃⌥↑·⌃⌥C)',
        places: {
            left: '화면 왼쪽 절반 (⌃⌥←)',
            right: '화면 오른쪽 절반 (⌃⌥→)',
            full: '화면 전체 (⌃⌥↑)',
            center: '가운데 (⌃⌥C)',
        },
        paneSwap: '옆 패널과 자리 바꾸기',
        paneSwitch: '다른 프로필로 바꾸기',
        paneRemove: '분할에서 빼기 (프로필은 계속 실행)',
        divider: '끌어서 비율 조정, 두 번 누르면 같은 비율',
        appliesTo: name => `${name}에 적용`,
        profileName: '프로필 이름',
        newProfile: '새 프로필 만들기',
        closeProfile: name => `${name} 닫기`,
        tabMenu: '끌어서 순서·패널 바꾸기, 우클릭하면 이름 바꾸기, 패널에 놓기, 닫기, 삭제',
        profileHint: '비우면 기본 이름으로 돌아간다. Enter로 저장, Esc로 취소.',
        web: '웹',
        offline: '오프라인',
        custom: '직접 입력',
        settings: 'Studio 설정',
        settingsLead: 'Studio 패널과 창 테두리에만 적용된다. DoU 앱의 테마와 언어는 앱 설정에서 바꾼다.',
        palette: '팔레트',
        mode: '화면 모드',
        modes: { light: '라이트', dark: '다크', auto: '시스템' },
        language: 'Studio 언어',
        languageHelp: '메뉴 막대와 트레이 메뉴도 같은 언어를 쓴다.',
        languages: { auto: '시스템', ko: '한국어', en: 'English' },
        palettes: {
            default: '기본',
            dracula: 'Dracula',
            'tokyo-night': 'Tokyo Night',
            forest: 'Forest',
            'one-dark': 'One Dark',
            nord: 'Nord',
            catppuccin: 'Catppuccin',
            solarized: 'Solarized',
            contrast: '고대비',
        },
    },
    en: {
        tabs: {
            'mini-app': 'Mini-app',
            permissions: 'Permissions',
            keys: 'Keys',
            deploy: 'Deploy',
            register: 'Register',
            screen: 'Screen',
            theme: 'Theme',
            app: 'App settings',
            env: 'Environment',
            notify: 'Notifications',
            net: 'Network',
            logs: 'Logs',
            agent: 'Agent',
            profiles: 'Profiles',
        },
        panel: `Studio panel (${shortcut})`,
        close: 'Close Studio',
        switchApp: 'Switch app',
        profiles: 'Profiles',
        unread: count => `${count} unread`,
        local: 'local',
        localSource: 'local web, this run only',
        focusedProfile: 'focused',
        onScreen: 'on screen',
        split: 'Pane layout',
        presets: {
            single: 'One',
            halves: 'Side by side',
            stacked: 'Top and bottom',
            'two-one': 'Wide left, 2:1',
            thirds: 'Three columns',
            grid: '2 × 2',
        },
        presetNeeds: count => `Needs ${count} profiles`,
        placement: 'Window placement (⌃⌥←, ⌃⌥→, ⌃⌥↑, ⌃⌥C while Studio is in front)',
        places: {
            left: 'Left half of the screen (⌃⌥←)',
            right: 'Right half of the screen (⌃⌥→)',
            full: 'Whole screen (⌃⌥↑)',
            center: 'Center (⌃⌥C)',
        },
        paneSwap: 'Swap with the next pane',
        paneSwitch: 'Show another profile here',
        paneRemove: 'Take out of the split (the profile keeps running)',
        divider: 'Drag to resize, double-click for equal sizes',
        appliesTo: name => `Applies to ${name}`,
        profileName: 'Profile name',
        newProfile: 'New profile',
        closeProfile: name => `Close ${name}`,
        tabMenu: 'Drag to reorder or drop on a pane; right-click to rename, place in a pane, close or delete',
        profileHint: 'Leave it empty for the default name. Enter saves, Esc cancels.',
        web: 'Web',
        offline: 'Offline',
        custom: 'Custom',
        settings: 'Studio settings',
        settingsLead:
            "Applies to the Studio panel and the window frame only. The DoU app's theme and language are in App settings.",
        palette: 'Palette',
        mode: 'Appearance',
        modes: { light: 'Light', dark: 'Dark', auto: 'System' },
        language: 'Studio language',
        languageHelp: 'The menu bar and tray menus use the same language.',
        languages: { auto: 'System', ko: '한국어', en: 'English' },
        palettes: {
            default: 'Default',
            dracula: 'Dracula',
            'tokyo-night': 'Tokyo Night',
            forest: 'Forest',
            'one-dark': 'One Dark',
            nord: 'Nord',
            catppuccin: 'Catppuccin',
            solarized: 'Solarized',
            contrast: 'High contrast',
        },
    },
};

const TABS = ['screen', 'theme', 'app', 'env', 'notify', 'net', 'logs', 'agent', 'profiles'];
const SOON = ['permissions', 'register'];
const LOADERS = {
    'mini-app': () => import('./tabs/miniapp.js'),
    keys: () => import('./tabs/keys.js'),
    deploy: () => import('./tabs/deploy.js'),
    ...Object.fromEntries(SOON.map(id => [id, () => import('./tabs/soon.js').then(module => module.tab(id))])),
    screen: () => import('./tabs/screen.js'),
    theme: () => import('./tabs/theme.js'),
    app: () => import('./tabs/app.js'),
    env: () => import('./tabs/env.js'),
    notify: () => import('./tabs/notify.js'),
    net: () => import('./tabs/net.js'),
    logs: () => import('./tabs/logs.js'),
    agent: () => import('./tabs/agent.js'),
    profiles: () => import('./tabs/profiles.js'),
};
const TAB_KEY = 'dou-studio-tab';
const tabKey = kind => (kind === 'mini-app' ? `${TAB_KEY}:mini-app` : TAB_KEY);

const S = {
    lang: (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en',
    choice: 'auto',
    expanded: false,
    tab: 'agent',
    settingsOpen: false,
    profile: { name: '', custom: false, shown: false, kind: 'dou-web', tabs: TABS },
    profiles: [],
    sharesWindow: false,
    layout: null,
    arrangement: null,
};
try {
    const saved = localStorage.getItem(TAB_KEY);
    if (TABS.includes(saved)) S.tab = saved;
} catch {
    S.tab = 'agent';
}
const t = () => TEXT[S.lang] || TEXT.en;
const context = {
    lang: () => S.lang,
    kind: () => S.profile.kind || 'dou-web',
    profile: () => S.profile.name || '',
    el,
    invoke,
    notice: agent.notice,
    fail: agent.fail,
};
const shownTabs = () => {
    const known = (S.profile.tabs || TABS).filter(id => LOADERS[id]);
    return known.length > 0 ? known : TABS;
};
const savedTab = kind => {
    try {
        return localStorage.getItem(tabKey(kind));
    } catch {
        return null;
    }
};

const labelSwitch = () => {
    const { switchApp } = t();
    $('app-switch').setAttribute('aria-label', S.profile.shown ? `${switchApp} (${S.profile.name})` : switchApp);
};

const labelChrome = () => {
    const T = t();
    document.documentElement.lang = S.lang;
    $('panel-toggle').setAttribute('aria-label', T.panel);
    $('panel-toggle').dataset.tip = T.panel;
    $('panel-close').setAttribute('aria-label', T.close);
    $('settings-button').setAttribute('aria-label', T.settings);
    $('settings-button').dataset.tip = T.settings;
    labelSwitch();
    $('profile-name').setAttribute('aria-label', T.profileName);
    $('profile-name').placeholder = T.profileName;
    $('profile-name').dataset.tip = T.profileHint;
    const nav = $('studio-nav');
    nav.replaceChildren(
        ...shownTabs().map(id =>
            el(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    id: 'studio-tab-' + id,
                    'aria-selected': String(id === S.tab),
                    'aria-controls': 'tab-body',
                    onclick: () => select(id),
                },
                T.tabs[id]
            )
        )
    );
    $('tab-body').setAttribute('aria-labelledby', 'studio-tab-' + S.tab);
};

let renderTurn = 0;
let staleTab = false;
let pointerHeld = false;
let renderedTab = null;
const renderTab = async () => {
    if (!S.expanded) return;
    staleTab = false;
    const turn = ++renderTurn;
    const body = $('tab-body');
    const keep = renderedTab === S.tab ? body.scrollTop : 0;
    try {
        const module = await LOADERS[S.tab]();
        if (turn !== renderTurn) return;
        await module.render(body, context);
        if (turn !== renderTurn) return;
        renderedTab = S.tab;
        body.scrollTop = keep;
    } catch (error) {
        agent.fail(error?.message || error);
    }
};

const SELF_PAINTED = ['agent', 'logs'];
const typing = () => {
    const active = document.activeElement;
    return active instanceof HTMLInputElement && $('tab-body').contains(active);
};
let lastView = null;
const paintNet = view => {
    if (view) lastView = view;
    const net = lastView?.state?.net;
    const badge = $('net-badge');
    if (!net || (!net.offline && !net.latencyMs)) {
        badge.hidden = true;
        return;
    }
    badge.hidden = false;
    badge.dataset.offline = String(Boolean(net.offline));
    badge.textContent = net.offline ? t().offline : `+${net.latencyMs} ms`;
};
const studioChanged = event => {
    paintNet(event?.payload);
    if (!S.expanded || SELF_PAINTED.includes(S.tab)) return;
    if (typing()) {
        staleTab = true;
        return;
    }
    renderTab();
};
const redrawStale = () => {
    if (!staleTab || pointerHeld || typing()) return;
    renderTab();
};
document.addEventListener(
    'pointerdown',
    () => {
        pointerHeld = true;
    },
    true
);
document.addEventListener(
    'pointerup',
    () => {
        pointerHeld = false;
        setTimeout(redrawStale, 0);
    },
    true
);

const select = id => {
    S.tab = id;
    try {
        localStorage.setItem(tabKey(S.profile.kind), id);
    } catch {
        S.tab = id;
    }
    for (const button of $('studio-nav').children) {
        button.setAttribute('aria-selected', String(button.id === 'studio-tab-' + id));
    }
    $('tab-body').setAttribute('aria-labelledby', 'studio-tab-' + id);
    renderTab();
};

const applyLayout = layout => {
    if (!layout) return;
    const root = document.documentElement;
    const was = S.expanded;
    S.expanded = layout.expanded === true;
    root.dataset.expanded = String(S.expanded);
    root.style.setProperty('--title-bar', (layout.titleBar ?? 40) + 'px');
    root.style.setProperty('--inset-left', (layout.insetLeft ?? 0) + 'px');
    if (layout.panel) root.style.setProperty('--panel-width', layout.panel.width + 'px');
    $('panel').hidden = !S.expanded;
    $('panel-toggle').setAttribute('aria-pressed', String(S.expanded));
    const badge = $('build-badge');
    badge.textContent = layout.build || '';
    badge.dataset.build = layout.build || '';
    const size = $('device-size');
    S.layout = layout;
    if (layout.arrangement) S.arrangement = layout.arrangement;
    paintPanes();
    paintSplit();
    if (S.expanded && layout.main && layout.stage) {
        size.hidden = false;
        size.textContent = sizeText(layout);
    } else {
        size.hidden = true;
        closeSettings();
    }
    if (S.expanded && !was) renderTab();
};

const sizeText = layout => {
    const frame = layout.frame;
    if (!frame) return `${Math.round(layout.main.width)} × ${Math.round(layout.main.height)}`;
    const percent = Math.round((layout.scale ?? 1) * 100) + '%';
    const size = `${Math.round(frame.width)}×${Math.round(frame.height)}`;
    const name = frame.view === 'web' ? t().web : frame.label === 'custom' ? t().custom : frame.label;
    return `${name} ${size} · ${percent}`;
};

const setExpanded = expanded => invoke('studio_set_expanded', { expanded }).then(applyLayout).catch(agent.fail);

const paintSettings = () => {
    const T = t();
    const box = $('settings');
    const segmented = (label, values, names, chosen, pick) =>
        el(
            'div',
            { class: 'segmented', role: 'radiogroup', 'aria-label': label },
            values.map(value =>
                el(
                    'button',
                    {
                        type: 'button',
                        role: 'radio',
                        'aria-checked': String(value === chosen),
                        onclick: () => pick(value),
                    },
                    names[value]
                )
            )
        );
    const preview = value =>
        el(
            'span',
            { class: 'preview', 'data-theme': value, 'data-scheme': theme.scheme(), 'aria-hidden': 'true' },
            el('span', { class: 'p-side' }, el('span', { class: 'p-nav' }), el('span', { class: 'p-line' })),
            el(
                'span',
                { class: 'p-main' },
                el('span', { class: 'p-title' }),
                el('span', { class: 'p-card' }, el('span', { class: 'p-line' }), el('span', { class: 'p-button' }))
            )
        );
    const palettes = el(
        'div',
        { class: 'themes', role: 'radiogroup', 'aria-label': T.palette },
        theme.palettes.map(value =>
            el(
                'button',
                {
                    type: 'button',
                    class: 'theme',
                    role: 'radio',
                    'aria-checked': String(value === theme.palette()),
                    onclick: () => {
                        theme.setPalette(value);
                        paintSettings();
                    },
                },
                preview(value),
                el('span', { class: 'name' }, T.palettes[value])
            )
        )
    );
    box.replaceChildren(
        el('h1', { class: 'settings-title', id: 'settings-title' }, T.settings),
        el('p', { class: 'muted' }, T.settingsLead),
        el('h2', {}, T.palette),
        palettes,
        el('h2', {}, T.mode),
        segmented(T.mode, ['light', 'dark', 'auto'], T.modes, theme.mode(), value => {
            theme.setMode(value);
            paintSettings();
        }),
        el('h2', {}, T.language),
        segmented(T.language, ['auto', 'ko', 'en'], T.languages, S.choice, setLanguage),
        el('p', { class: 'muted' }, T.languageHelp)
    );
};

const openSettings = () => {
    S.settingsOpen = true;
    paintSettings();
    $('settings').hidden = false;
    $('settings-button').setAttribute('aria-expanded', 'true');
    $('settings').querySelector('[aria-checked="true"]')?.focus();
};
function closeSettings(focusButton = false) {
    if (!S.settingsOpen) return;
    S.settingsOpen = false;
    $('settings').hidden = true;
    $('settings-button').setAttribute('aria-expanded', 'false');
    if (focusButton) $('settings-button').focus();
}

const tabCount = row => Math.max(row.badge, row.shown ? 0 : row.unread);
const tabCountText = row => (tabCount(row) > 99 ? '99+' : String(tabCount(row)));

const unreadCount = row =>
    tabCount(row) > 0 ? el('span', { class: 'profile-unread', 'aria-hidden': 'true' }, tabCountText(row)) : null;

const profileLabel = row => {
    const T = t();
    const parts = [row.name];
    if (row.focused) parts.push(T.focusedProfile);
    else if (row.shown) parts.push(T.onScreen);
    if (tabCount(row) > 0) parts.push(T.unread(tabCount(row)));
    if (S.mixedStages && row.stage) parts.push(row.stage);
    if (row.loopback) parts.push(T.localSource);
    return parts.join(', ');
};

const tint = (node, color) => {
    node.style.setProperty('--profile-color', color);
    return node;
};

const dot = color => tint(el('span', { class: 'profile-dot', 'aria-hidden': 'true' }), color);

const closeProfile = row =>
    invoke('studio_profile_close', { dir: row.dir })
        .then(() => refreshProfiles())
        .catch(agent.fail);

const tabMenu = (event, row) => {
    event.preventDefault();
    invoke('studio_profile_menu', { id: row.id, x: event.clientX, y: event.clientY }).catch(agent.fail);
};

const drag = { id: null, x: 0, y: 0, moved: false, target: null, swallow: false };

const dropTarget = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const pane = hit?.closest?.('[data-pane-at]');
    if (pane) return { node: pane, pane: Number(pane.dataset.paneAt) };
    const tab = hit?.closest?.('#profile-tabs .profile-tab[data-id]');
    if (tab && tab.dataset.id !== drag.id) return { node: tab, tab: tab.dataset.id };
    return null;
};

const markTarget = target => {
    if (drag.target?.node === target?.node) return;
    if (drag.target) delete drag.target.node.dataset.dropTarget;
    drag.target = target;
    if (target) target.node.dataset.dropTarget = 'true';
};

const dropTab = (id, target) => {
    if (!S.layout) return;
    const shown = shownIds();
    if (target.pane !== undefined) {
        if (target.pane >= shown.length) return;
        const from = shown.indexOf(id);
        if (from === target.pane) return;
        if (from >= 0) [shown[from], shown[target.pane]] = [shown[target.pane], shown[from]];
        else shown[target.pane] = id;
        splitSet({ ids: shown });
        return;
    }
    const order = S.profiles.map(row => row.id).filter(other => other !== id);
    const to = S.profiles.findIndex(row => row.id === target.tab);
    const from = S.profiles.findIndex(row => row.id === id);
    if (to < 0 || from < 0) return;
    order.splice(to, 0, id);
    const next = order.slice(0, Math.max(shown.length, 1));
    if (next.join('\n') === shown.join('\n')) return;
    splitSet({ ids: next });
};

const startTabDrag = (event, row) => {
    if (event.button !== 0) return;
    const tab = event.currentTarget;
    Object.assign(drag, { id: row.id, x: event.clientX, y: event.clientY, moved: false, target: null });
    const move = moved => {
        if (!drag.moved && Math.hypot(moved.clientX - drag.x, moved.clientY - drag.y) < 6) return;
        if (!drag.moved) {
            drag.moved = true;
            document.documentElement.dataset.tabDrag = 'true';
            tab.dataset.dragging = 'true';
        }
        markTarget(dropTarget(moved.clientX, moved.clientY));
    };
    const up = ended => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        delete tab.dataset.dragging;
        delete document.documentElement.dataset.tabDrag;
        const target = ended.type === 'pointerup' ? dropTarget(ended.clientX, ended.clientY) : null;
        markTarget(null);
        if (drag.moved) {
            drag.swallow = true;
            setTimeout(() => (drag.swallow = false), 0);
            if (target) dropTab(drag.id, target);
        }
        drag.id = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
};

const paintTabs = () => {
    const T = t();
    const rows = S.profiles;
    const tabs = $('profile-tabs');
    const many = rows.length > 1;
    tabs.hidden = !many;
    tabs.setAttribute('aria-label', T.profiles);
    const kept = document.activeElement?.closest?.('#profile-tabs [data-id]')?.dataset.id;
    tabs.replaceChildren(
        ...(many ? rows : []).map(row =>
            tint(
                el(
                    'span',
                    {
                        class: 'profile-tab-item',
                        'data-current': String(row.focused),
                        oncontextmenu: event => tabMenu(event, row),
                    },
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'profile-tab',
                            'data-id': row.id,
                            'data-shown': String(row.shown),
                            'aria-current': row.focused ? 'true' : 'false',
                            'aria-label': profileLabel(row),
                            'data-tip': T.tabMenu,
                            onpointerdown: event => startTabDrag(event, row),
                            onclick: () => drag.swallow || selectProfile(row.id),
                        },
                        dot(row.color),
                        el('span', { class: 'profile-tab-name' }, row.name),
                        S.mixedStages && row.stage
                            ? el('span', { class: 'build-badge profile-stage', 'data-build': row.stage }, row.stage)
                            : null,
                        row.loopback
                            ? el('span', { class: 'build-badge profile-stage', 'data-build': 'local' }, T.local)
                            : null,
                        unreadCount(row)
                    ),
                    row.closable
                        ? el(
                              'button',
                              {
                                  type: 'button',
                                  class: 'profile-tab-close',
                                  'aria-label': T.closeProfile(row.name),
                                  'data-tip': T.closeProfile(row.name),
                                  onclick: event => {
                                      event.stopPropagation();
                                      closeProfile(row);
                                  },
                              },
                              el('span', { 'aria-hidden': 'true' }, '×')
                          )
                        : null
                ),
                row.color
            )
        )
    );
    if (kept) tabs.querySelector(`[data-id="${CSS.escape(kept)}"]`)?.focus();
    const add = $('profile-add');
    add.hidden = !S.sharesWindow;
    add.setAttribute('aria-label', T.newProfile);
    add.dataset.tip = T.newProfile;
    $('app-profile').hidden = many || !S.profile.shown;
};

const PRESETS = [
    { name: 'single', count: 1, cells: [[0, 0, 100, 100]] },
    {
        name: 'halves',
        count: 2,
        cells: [
            [0, 0, 50, 100],
            [50, 0, 50, 100],
        ],
    },
    {
        name: 'stacked',
        count: 2,
        cells: [
            [0, 0, 100, 50],
            [0, 50, 100, 50],
        ],
    },
    {
        name: 'two-one',
        count: 2,
        cells: [
            [0, 0, 66, 100],
            [66, 0, 34, 100],
        ],
    },
    {
        name: 'thirds',
        count: 3,
        cells: [
            [0, 0, 34, 100],
            [33, 0, 34, 100],
            [66, 0, 34, 100],
        ],
    },
    {
        name: 'grid',
        count: 4,
        cells: [
            [0, 0, 50, 50],
            [50, 0, 50, 50],
            [0, 50, 50, 50],
            [50, 50, 50, 50],
        ],
    },
];
const PLACES = [
    { name: 'left', cells: [[0, 0, 50, 100]] },
    { name: 'right', cells: [[50, 0, 50, 100]] },
    { name: 'full', cells: [[0, 0, 100, 100]] },
    { name: 'center', cells: [[22, 18, 56, 64]] },
];

const boxIcon = (cells, filled = false) =>
    el(
        'span',
        { class: 'box-icon', 'data-filled': String(filled), 'aria-hidden': 'true' },
        ...cells.map(([x, y, w, h]) => {
            const cell = el('span');
            cell.style.left = x + '%';
            cell.style.top = y + '%';
            cell.style.width = w + '%';
            cell.style.height = h + '%';
            return cell;
        })
    );

const currentPreset = () => S.layout?.arrangement?.preset ?? S.arrangement?.preset ?? null;

let paintedSplit = null;

const paintSplit = () => {
    const T = t();
    const rows = S.profiles;
    const key = [S.lang, rows.length, currentPreset()].join('|');
    if (key === paintedSplit) return;
    paintedSplit = key;
    const box = $('split');
    box.hidden = rows.length < 2;
    box.setAttribute('aria-label', T.split);
    const chosen = currentPreset();
    box.replaceChildren(
        ...(rows.length < 2 ? [] : PRESETS).map(preset => {
            const enough = rows.length >= preset.count;
            const label = enough
                ? T.presets[preset.name]
                : `${T.presets[preset.name]} · ${T.presetNeeds(preset.count)}`;
            return el(
                'button',
                {
                    type: 'button',
                    role: 'radio',
                    class: 'split-button',
                    'data-preset': preset.name,
                    'aria-checked': String(chosen === preset.name),
                    'aria-label': label,
                    'data-tip': label,
                    disabled: !enough,
                    onclick: () => setPreset(preset.name),
                },
                boxIcon(preset.cells)
            );
        })
    );
    const place = $('placement');
    place.hidden = false;
    place.setAttribute('aria-label', T.placement);
    place.replaceChildren(
        ...PLACES.map(item =>
            el(
                'button',
                {
                    type: 'button',
                    class: 'split-button',
                    'data-place': item.name,
                    'aria-label': T.places[item.name],
                    'data-tip': T.places[item.name],
                    onclick: () => placeWindow(item.name),
                },
                boxIcon(item.cells, true)
            )
        )
    );
};

const paintApplies = () => {
    const focused = S.profiles.find(row => row.focused);
    const box = $('applies');
    box.hidden = S.profiles.length < 2 || !focused;
    if (!focused) return;
    $('applies-dot').style.setProperty('--profile-color', focused.color);
    $('applies-name').textContent = t().appliesTo(focused.name);
};

const shownIds = () => (S.layout?.panes || []).map(pane => pane.id).filter(Boolean);

const paneAction = (event, action) => {
    event.stopPropagation();
    action();
};

const swapPane = at => {
    const ids = shownIds();
    const other = at + 1 < ids.length ? at + 1 : at - 1;
    if (other < 0) return;
    [ids[at], ids[other]] = [ids[other], ids[at]];
    splitSet({ ids });
};

const removePane = at => {
    const ids = shownIds();
    if (ids.length < 2) return;
    ids.splice(at, 1);
    splitSet({ ids });
};

const paneMenu = (event, at) => {
    const box = event.currentTarget.getBoundingClientRect();
    invoke('studio_pane_menu', { at, x: box.left, y: box.bottom + 2 }).catch(agent.fail);
};

const lineOf = panes => {
    const direction = S.layout?.arrangement?.direction;
    if (panes.length < 2) return null;
    if (direction === 'row' && panes.every(pane => pane.area.y === panes[0].area.y)) return 'row';
    if (direction === 'column' && panes.every(pane => pane.area.x === panes[0].area.x)) return 'column';
    return null;
};

const divider = { busy: false, pending: null, active: false };

let paintedPanes = null;

const asWeights = sizes => {
    const most = Math.max(...sizes, 1);
    return sizes.map(size => Math.max(0.01, Math.round((size / most) * 10000) / 100));
};

const sendWeights = weights => {
    if (divider.busy) {
        divider.pending = weights;
        return;
    }
    divider.busy = true;
    invoke('studio_split_set', { weights })
        .catch(agent.fail)
        .finally(() => {
            divider.busy = false;
            const next = divider.pending;
            divider.pending = null;
            if (next) sendWeights(next);
        });
};

const dividerFor = (panes, at, line, origin) => {
    const T = t();
    const across = line === 'row';
    const before = panes[at].area;
    const after = panes[at + 1].area;
    const edge = across ? after.x - origin.x : after.y - origin.y;
    const handle = el('div', {
        class: 'pane-divider',
        'data-line': line,
        role: 'separator',
        'aria-orientation': across ? 'vertical' : 'horizontal',
        'aria-label': T.divider,
        'data-tip': T.divider,
    });
    if (across) handle.style.left = edge - 4 + 'px';
    else handle.style.top = edge - 4 + 'px';
    const least = across ? (S.layout?.minPane?.width ?? 280) : (S.layout?.minPane?.height ?? 160);
    const sizes = () => panes.map(pane => (across ? pane.area.width : pane.area.height));
    handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        if (event.detail >= 2) {
            sendWeights(panes.map(() => 1));
            return;
        }
        handle.setPointerCapture(event.pointerId);
        handle.dataset.dragging = 'true';
        divider.active = true;
        document.documentElement.dataset.resizing = line;
        const stage = $('stage').getBoundingClientRect();
        const start = across ? before.x - origin.x : before.y - origin.y;
        const end = across ? after.x + after.width - origin.x : after.y + after.height - origin.y;
        const move = moved => {
            const at0 = (across ? moved.clientX - stage.left : moved.clientY - stage.top) - start;
            const pair = end - start;
            const first = Math.round(Math.min(Math.max(at0, least), pair - least));
            if (!(pair >= 2 * least)) return;
            const next = sizes();
            next[at] = first;
            next[at + 1] = pair - first;
            handle.style[across ? 'left' : 'top'] = start + first - 4 + 'px';
            sendWeights(asWeights(next));
        };
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            delete handle.dataset.dragging;
            delete document.documentElement.dataset.resizing;
            divider.active = false;
            paintedPanes = null;
            paintPanes();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
    });
    return handle;
};

const paintMainUnread = panes => {
    const row = panes.length === 1 ? S.profiles.find(item => item.id === panes[0].id) : null;
    const node = $('main-unread');
    const count = row ? tabCount(row) : 0;
    node.hidden = count === 0;
    node.textContent = count > 0 ? tabCountText(row) : '';
    if (count > 0) node.setAttribute('aria-label', t().unread(count));
    else node.removeAttribute('aria-label');
};

const focusedPaneButton = () => {
    const button = document.activeElement?.closest?.('.pane-head button');
    const head = button?.closest('.pane-head');
    return head ? { id: head.dataset.id, index: [...head.querySelectorAll('button')].indexOf(button) } : null;
};

const restorePaneHeads = kept => {
    const heads = [...$('stage').querySelectorAll('.pane-head')];
    if (kept) {
        const head = heads.find(item => item.dataset.id === kept.id);
        head?.querySelectorAll('button')[kept.index]?.focus();
    }
    if (drag.target?.pane === undefined) return;
    const node = heads[drag.target.pane];
    markTarget(node ? { node, pane: drag.target.pane } : null);
};

const updatePaneHeads = () => {
    for (const head of $('stage').querySelectorAll('.pane-head')) {
        const row = S.profiles.find(item => item.id === head.dataset.id);
        if (!row) continue;
        const title = head.querySelector('.pane-title');
        title.setAttribute('aria-label', profileLabel(row));
        const name = title.querySelector('.pane-name');
        if (name.textContent !== row.name) name.textContent = row.name;
        const shown = title.querySelector('.profile-unread');
        const next = unreadCount(row);
        if (shown?.textContent === next?.textContent) continue;
        if (shown && next) shown.textContent = next.textContent;
        else if (next) title.append(next);
        else shown.remove();
    }
};

const paintPanes = () => {
    const T = t();
    const layout = S.layout;
    const stage = $('stage');
    const panes = Array.isArray(layout?.panes) ? layout.panes : [];
    paintMainUnread(panes);
    updatePaneHeads();
    if (divider.active) return;
    const rowColors = panes.map(pane => S.profiles.find(row => row.id === pane.id)?.color);
    const drawn = JSON.stringify([layout, S.lang, rowColors]);
    if (drawn === paintedPanes) return;
    paintedPanes = drawn;
    const many = panes.length > 1;
    const origin = layout?.stage || { x: 0, y: 0 };
    const place = (node, rect) => {
        node.style.left = rect.x - origin.x + 'px';
        node.style.top = rect.y - origin.y + 'px';
        node.style.width = rect.width + 'px';
        node.style.height = rect.height + 'px';
    };
    const line = lineOf(panes);
    const kept = focusedPaneButton();
    stage.replaceChildren(
        ...panes.map((pane, at) => {
            const row = S.profiles.find(item => item.id === pane.id);
            const color = pane.color || row?.color || 'var(--accent)';
            const box = tint(
                el('div', {
                    class: 'pane',
                    'data-split': String(many),
                    'data-focused': String(many && pane.focused === true),
                }),
                color
            );
            if (pane.area) place(box, pane.area);
            if (S.expanded && pane.main) {
                const device = el('div', { class: 'device', 'data-view': pane.frame?.view || 'device' });
                place(device, {
                    x: pane.main.x - (pane.area?.x ?? 0) + origin.x,
                    y: pane.main.y - (pane.area?.y ?? 0) + origin.y,
                    width: pane.main.width,
                    height: pane.main.height,
                });
                box.append(device);
            }
            if (many) {
                const action = (text, glyph, run) =>
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'pane-action',
                            'aria-label': text,
                            'data-tip': text,
                            onclick: event => paneAction(event, () => run(event)),
                        },
                        el('span', { 'aria-hidden': 'true' }, glyph)
                    );
                box.append(
                    el(
                        'div',
                        { class: 'pane-head', 'data-pane-at': String(at), 'data-id': pane.id },
                        el(
                            'button',
                            {
                                type: 'button',
                                class: 'pane-title',
                                'aria-label': row ? profileLabel(row) : pane.id,
                                onclick: () => pane.id && selectProfile(pane.id),
                            },
                            dot(color),
                            el('span', { class: 'pane-name' }, row?.name || pane.id || ''),
                            row ? unreadCount(row) : null
                        ),
                        el(
                            'span',
                            { class: 'pane-actions' },
                            action(T.paneSwap, '⇄', () => swapPane(at)),
                            action(T.paneSwitch, '⋯', event => paneMenu(event, at)),
                            action(T.paneRemove, '×', () => removePane(at))
                        )
                    )
                );
            }
            return box;
        }),
        ...(line ? panes.slice(0, -1).map((_, at) => dividerFor(panes, at, line, origin)) : [])
    );
    restorePaneHeads(kept);
};

const paintProfiles = () => {
    paintTabs();
    paintSplit();
    paintApplies();
    paintPanes();
};

const rowsOf = listing => (Array.isArray(listing) ? listing : listing?.profiles);

let profilesRender = null;
const renderProfilesSoon = () => {
    clearTimeout(profilesRender);
    profilesRender = setTimeout(() => {
        if (S.expanded && S.tab === 'profiles' && !typing()) renderTab();
    }, 400);
};

const applyProfiles = listing => {
    const list = rowsOf(listing);
    if (!Array.isArray(list)) return;
    if (typeof listing?.sharesWindow === 'boolean') S.sharesWindow = listing.sharesWindow;
    if (listing?.arrangement) S.arrangement = listing.arrangement;
    S.profiles = list
        .filter(row => row && typeof row.id === 'string')
        .map(row => ({
            id: row.id,
            dir: typeof row.dir === 'string' ? row.dir : '',
            name: String(row.name || row.id),
            color: typeof row.color === 'string' && /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : '#888888',
            focused: row.focused === true,
            shown: row.shown === true,
            closable: row.closable === true,
            unread: Number.isFinite(row.unread) ? Math.max(0, Math.floor(row.unread)) : 0,
            badge: Number.isFinite(row.badge) ? Math.max(0, Math.floor(row.badge)) : 0,
            stage: row.stage === 'prod' || row.stage === 'dev' ? row.stage : null,
            loopback: row.loopback === true,
        }));
    S.mixedStages = new Set(S.profiles.map(row => row.stage).filter(Boolean)).size > 1;
    paintProfiles();
    const chosen = S.profiles.find(row => row.focused)?.id ?? null;
    if (!agent.setProfile(chosen)) {
        if (S.expanded && S.tab === 'profiles') renderProfilesSoon();
        return;
    }
    refreshProfile();
    if (S.expanded) {
        renderedTab = null;
        renderTab();
    }
};

const refreshProfiles = () =>
    invoke('studio_profiles')
        .then(applyProfiles)
        .catch(() => null);

const selectProfile = id => {
    if (S.profiles.find(row => row.focused)?.id === id) return;
    invoke('studio_profile_select', { id })
        .then(listing => (rowsOf(listing) ? applyProfiles(listing) : refreshProfiles()))
        .catch(agent.fail);
};

const splitSet = args =>
    invoke('studio_split_set', args)
        .then(listing => (rowsOf(listing) ? applyProfiles(listing) : refreshProfiles()))
        .catch(agent.fail);

const setPreset = preset => splitSet({ preset });

const placeWindow = area => invoke('studio_window_place', { area }).catch(agent.fail);

const paintProfile = profile => {
    const kind = S.profile.kind;
    const tabs = (S.profile.tabs || []).join();
    S.profile = profile ? { ...S.profile, ...profile } : S.profile;
    if (S.profile.kind !== kind || (S.profile.tabs || []).join() !== tabs) {
        const shown = shownTabs();
        const saved = savedTab(S.profile.kind);
        if (!shown.includes(S.tab) || S.profile.kind !== kind) {
            S.tab = shown.includes(saved) ? saved : shown[0];
        }
        renderedTab = null;
        labelChrome();
        renderTab();
    }
    const label = $('app-profile');
    label.textContent = S.profile.name;
    label.hidden = !S.profile.shown || S.profiles.length > 1;
    labelSwitch();
};

const refreshProfile = () =>
    invoke('studio_profile')
        .then(paintProfile)
        .catch(() => null);

const createProfile = () =>
    LOADERS.profiles()
        .then(module => {
            module.openCreate($('build-badge').dataset.build);
            renderedTab = null;
            select('profiles');
            if (!S.expanded) setExpanded(true);
        })
        .catch(agent.fail);

const askDelete = event => {
    const row = event?.payload;
    if (!row || typeof row.dir !== 'string') return;
    if (S.tab !== 'profiles') select('profiles');
    LOADERS.profiles()
        .then(module => module.confirmDelete({ dir: row.dir, name: String(row.name || row.dir) }, context))
        .then(() => refreshProfiles())
        .catch(agent.fail);
};

const endRename = () => {
    $('profile-name').hidden = true;
    $('app-switch').hidden = false;
};

const startRename = () => {
    const input = $('profile-name');
    input.value = S.profile.name;
    $('app-switch').hidden = true;
    input.hidden = false;
    input.focus();
    input.select();
};

$('profile-name').addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
        event.preventDefault();
        endRename();
        $('app-switch').focus();
    } else if (event.key === 'Enter') {
        event.preventDefault();
        invoke('studio_profile_rename', { name: $('profile-name').value })
            .then(paintProfile)
            .catch(agent.fail)
            .finally(() => {
                endRename();
                $('app-switch').focus();
            });
    }
});
$('profile-name').addEventListener('blur', () => setTimeout(endRename, 0));

const applyLanguage = ({ choice, lang }) => {
    S.choice = choice || 'auto';
    S.lang = TEXT[lang] ? lang : S.lang;
    labelChrome();
    paintNet();
    agent.setLanguage(S.lang);
    if (S.settingsOpen) paintSettings();
    paintProfiles();
    refreshProfile();
    refreshProfiles();
};

const setLanguage = choice =>
    invoke('agent_set_language', { choice })
        .then(value => {
            applyLanguage(value);
            renderTab();
        })
        .catch(agent.fail);

$('tab-body').addEventListener('focusout', () => setTimeout(redrawStale, 0));
$('panel-toggle').addEventListener('click', () => setExpanded(!S.expanded));
$('profile-add').addEventListener('click', createProfile);
$('panel-close').addEventListener('click', () => setExpanded(false));
$('settings-button').addEventListener('click', () => (S.settingsOpen ? closeSettings() : openSettings()));
$('app-switch').addEventListener('click', () => {
    const box = $('app-switch').getBoundingClientRect();
    invoke('studio_app_menu', { x: box.left, y: box.bottom + 4 }).catch(agent.fail);
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && S.settingsOpen) {
        event.preventDefault();
        closeSettings(true);
    }
});
document.addEventListener('mousedown', event => {
    if (!S.settingsOpen) return;
    if (event.target instanceof Element && event.target.closest('#settings, #settings-button')) return;
    closeSettings();
});
theme.onChange(() => S.settingsOpen && paintSettings());

labelChrome();
listen('studio-layout', event => applyLayout(event.payload)).catch(agent.fail);
listen('studio-changed', studioChanged).catch(agent.fail);
listen('studio-profile', event => {
    paintProfile(event.payload);
    refreshProfiles();
}).catch(agent.fail);
listen('studio-profile-rename', () => refreshProfile().then(startRename)).catch(agent.fail);
listen('studio-profile-delete', askDelete).catch(agent.fail);
listen('studio-profile-failed', ({ payload }) => agent.fail(payload)).catch(agent.fail);
listen('studio-profiles', event => applyProfiles(event.payload)).catch(agent.fail);
refreshProfile();
refreshProfiles();
invoke('studio_get')
    .then(paintNet)
    .catch(() => null);
invoke('agent_language')
    .then(applyLanguage)
    .catch(() => labelChrome())
    .then(() => invoke('studio_layout'))
    .then(applyLayout)
    .catch(agent.fail);
