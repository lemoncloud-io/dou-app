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
        unread: count => `안 읽은 알림 ${count}건`,
        local: 'local',
        localSource: '로컬 웹, 이번 실행 동안만',
        focusedProfile: '포커스',
        onScreen: '화면에 있음',
        split: '나란히 볼 프로필 수',
        splitCount: count => `${count}개`,
        appliesTo: name => `${name}에 적용`,
        profileName: '프로필 이름',
        newProfile: '새 프로필 만들기',
        closeProfile: name => `${name} 닫기`,
        tabMenu: '우클릭하면 이름 바꾸기, 패널에 놓기, 닫기, 삭제',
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
        split: 'Profiles side by side',
        splitCount: count => `${count} side by side`,
        appliesTo: name => `Applies to ${name}`,
        profileName: 'Profile name',
        newProfile: 'New profile',
        closeProfile: name => `Close ${name}`,
        tabMenu: 'Right-click to rename, place in a pane, close or delete',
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
const LOADERS = {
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

const S = {
    lang: (navigator.language || 'en').toLowerCase().startsWith('ko') ? 'ko' : 'en',
    choice: 'auto',
    expanded: false,
    tab: 'agent',
    settingsOpen: false,
    profile: { name: '', custom: false, shown: false },
    profiles: [],
    sharesWindow: false,
    creating: false,
    layout: null,
};
try {
    const saved = localStorage.getItem(TAB_KEY);
    if (TABS.includes(saved)) S.tab = saved;
} catch {
    S.tab = 'agent';
}
const t = () => TEXT[S.lang] || TEXT.en;
const context = { lang: () => S.lang, el, invoke, notice: agent.notice, fail: agent.fail };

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
        ...TABS.map(id =>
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
        localStorage.setItem(TAB_KEY, id);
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
    paintPanes();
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

const profileLabel = row => {
    const T = t();
    const parts = [row.name];
    if (row.focused) parts.push(T.focusedProfile);
    else if (row.shown) parts.push(T.onScreen);
    if (!row.shown && row.unread > 0) parts.push(T.unread(row.unread));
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
                            onclick: () => selectProfile(row.id),
                        },
                        dot(row.color),
                        el('span', { class: 'profile-tab-name' }, row.name),
                        S.mixedStages && row.stage
                            ? el('span', { class: 'build-badge profile-stage', 'data-build': row.stage }, row.stage)
                            : null,
                        row.loopback
                            ? el('span', { class: 'build-badge profile-stage', 'data-build': 'local' }, T.local)
                            : null,
                        !row.shown && row.unread > 0
                            ? el(
                                  'span',
                                  { class: 'profile-unread', 'aria-hidden': 'true' },
                                  row.unread > 99 ? '99+' : String(row.unread)
                              )
                            : null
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
    add.disabled = S.creating;
    add.setAttribute('aria-label', T.newProfile);
    add.dataset.tip = T.newProfile;
    $('app-profile').hidden = many || !S.profile.shown;
};

const paintSplit = () => {
    const T = t();
    const rows = S.profiles;
    const box = $('split');
    const most = Math.min(4, rows.length);
    const shown = rows.filter(row => row.shown).length;
    box.hidden = most < 2;
    box.setAttribute('aria-label', T.split);
    box.replaceChildren(
        ...Array.from({ length: most < 2 ? 0 : most }, (_, at) => at + 1).map(count =>
            el(
                'button',
                {
                    type: 'button',
                    role: 'radio',
                    class: 'split-button',
                    'aria-checked': String(count === shown),
                    'aria-label': T.splitCount(count),
                    'data-tip': T.splitCount(count),
                    onclick: () => setSplit(count),
                },
                el(
                    'span',
                    { class: 'split-icon', 'aria-hidden': 'true' },
                    ...Array.from({ length: count }, () => el('span'))
                )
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

const paintPanes = () => {
    const layout = S.layout;
    const stage = $('stage');
    const panes = Array.isArray(layout?.panes) ? layout.panes : [];
    const many = panes.length > 1;
    const origin = layout?.stage || { x: 0, y: 0 };
    const place = (node, rect) => {
        node.style.left = rect.x - origin.x + 'px';
        node.style.top = rect.y - origin.y + 'px';
        node.style.width = rect.width + 'px';
        node.style.height = rect.height + 'px';
    };
    stage.replaceChildren(
        ...panes.map(pane => {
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
                box.append(
                    el(
                        'button',
                        {
                            type: 'button',
                            class: 'pane-head',
                            'aria-label': row ? profileLabel(row) : pane.id,
                            onclick: () => pane.id && selectProfile(pane.id),
                        },
                        dot(color),
                        el('span', { class: 'pane-name' }, row?.name || pane.id || '')
                    )
                );
            }
            return box;
        })
    );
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

const setSplit = count =>
    invoke('studio_split', { count })
        .then(listing => (rowsOf(listing) ? applyProfiles(listing) : refreshProfiles()))
        .catch(agent.fail);

const paintProfile = profile => {
    S.profile = profile || S.profile;
    const label = $('app-profile');
    label.textContent = S.profile.name;
    label.hidden = !S.profile.shown || S.profiles.length > 1;
    labelSwitch();
};

const refreshProfile = () =>
    invoke('studio_profile')
        .then(paintProfile)
        .catch(() => null);

const createProfile = () => {
    if (S.creating) return;
    S.creating = true;
    paintTabs();
    invoke('studio_profile_create')
        .then(() => refreshProfiles())
        .then(() => refreshProfile())
        .then(() => startRename())
        .catch(agent.fail)
        .finally(() => {
            S.creating = false;
            paintTabs();
        });
};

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
