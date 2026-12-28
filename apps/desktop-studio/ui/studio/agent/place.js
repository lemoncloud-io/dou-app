(() => {
    const A = window.douAgent;
    if (!A) return;
    const { invoke, el } = A;
    const $ = id => document.getElementById(id);

    const TEXT = {
        ko: {
            buttonTip: '클라우드와 플레이스 바꾸기 — DoU 앱도 같이 바뀐다',
            menu: '클라우드와 플레이스',
            mySpace: '내 공간',
            mySpaceSub: '개인',
            places: n => `플레이스 ${n}`,
            now: '지금',
            cloudTip: name => `‘${name}’로 바꾸기`,
            cloudNow: '지금 쓰는 클라우드',
            siteNow: '지금 쓰는 플레이스',
            siteTip: name => `‘${name}’ 플레이스로 바꾸기`,
            note: '바꾸면 DoU 앱도 같이 바뀐다.',
            busy: '바꾸는 중이다. 끝난 뒤에 다시 시도해야 한다.',
            loading: '불러오는 중…',
            update: 'dou를 업데이트하면 여기서 클라우드와 플레이스를 바꿀 수 있다.',
            switched: name => `‘${name}’로 바꿨다.`,
            place: '플레이스',
            failed: m => `바꾸지 못했다. 잠시 뒤 다시 시도해야 한다. (${m})`,
        },
        en: {
            buttonTip: 'Switch cloud and place — the DoU app switches too',
            menu: 'Clouds and places',
            mySpace: 'My space',
            mySpaceSub: 'Personal',
            places: n => `${n} place${n === 1 ? '' : 's'}`,
            now: 'Now',
            cloudTip: name => `Switch to ‘${name}’`,
            cloudNow: 'The cloud in use now',
            siteNow: 'The place in use now',
            siteTip: name => `Switch to the ‘${name}’ place`,
            note: 'The DoU app switches too.',
            busy: 'A switch is running. Try again once it is done.',
            loading: 'Loading…',
            update: 'Update dou to switch clouds and places here.',
            switched: name => `Switched to ‘${name}’.`,
            place: 'Place',
            failed: m => `That did not switch. Try again in a moment. (${m})`,
        },
    };
    const t = () => TEXT[A.lang()] || TEXT.en;

    const P = {
        open: false,
        clouds: null,
        sites: null,
        active: null,
        update: false,
        loading: false,
        state: null,
        switching: false,
        key: '',
        index: 0,
    };

    const SVG = 'http://www.w3.org/2000/svg';
    const svg = (paths, size) => {
        const node = document.createElementNS(SVG, 'svg');
        node.setAttribute('viewBox', '0 0 24 24');
        node.setAttribute('width', String(size));
        node.setAttribute('height', String(size));
        node.setAttribute('aria-hidden', 'true');
        node.setAttribute('class', 'place-icon');
        for (const d of paths) {
            const path = document.createElementNS(SVG, 'path');
            path.setAttribute('d', d);
            node.append(path);
        }
        return node;
    };
    const chevron = () => svg(['M7 10l5 5 5-5'], 14);
    const check = () => svg(['M4 12l5 5L20 6'], 15);
    const pin = () =>
        svg(['M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z', 'M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'], 13);

    const statusName = cloud => (cloud.id === P.state?.cloud ? P.state.engine?.cloudName : null);
    const cloudName = cloud => (cloud.kind === 'relay' ? t().mySpace : cloud.name || statusName(cloud) || cloud.id);
    const activeCloud = () => P.clouds?.find(cloud => cloud.id === P.active) || null;
    const activeSite = () => P.sites?.sites.find(site => site.id === P.sites.active) || null;
    const initial = name =>
        String(name || '?')
            .trim()
            .charAt(0)
            .toUpperCase();

    const where = () => {
        const cloud = activeCloud();
        const name = cloud ? cloudName(cloud) : P.state?.engine?.cloudName;
        if (!name) return null;
        const site = activeSite();
        return site?.name ? `${name} · ${site.name}` : name;
    };

    const busy = () => P.switching;

    const load = async () => {
        P.loading = true;
        paint();
        const asked = A.profile?.();
        try {
            const [clouds, sites] = await Promise.all([
                invoke('agent_clouds'),
                invoke('agent_sites').catch(error =>
                    /update_needed/.test(String(error)) ? Promise.reject(error) : null
                ),
            ]);
            if (asked !== A.profile?.()) {
                P.loading = false;
                return;
            }
            P.clouds = clouds.clouds || [];
            P.active = clouds.active ?? P.clouds.find(cloud => cloud.kind === 'relay')?.id ?? null;
            P.sites = sites && (sites.cloudId == null || sites.cloudId === P.active) ? sites : null;
            P.update = false;
        } catch (error) {
            P.update = /update_needed/.test(String(error));
            if (!P.update) A.fail(error);
        }
        P.loading = false;
        paint();
    };

    const sync = state => {
        const nameBefore = P.state?.engine?.cloudName;
        P.state = state;
        const key = state?.signedIn && state.connected ? `${state.cloud}|${state.site}|${state.engine?.me}` : '';
        if (key !== P.key) {
            P.key = key;
            if (key) load();
            else {
                P.clouds = null;
                P.sites = null;
                paint();
            }
        } else if (state?.engine?.cloudName !== nameBefore) {
            paint();
        }
    };

    const switchTo = async (command, args, name) => {
        if (busy()) {
            A.notice(t().busy, true);
            paint();
            return;
        }
        close();
        P.switching = true;
        paint();
        try {
            await invoke(command, args);
            A.notice(t().switched(name));
        } catch (error) {
            const text = String(error);
            if (/^busy/.test(text)) A.notice(t().busy, true);
            else if (/update_needed/.test(text)) A.notice(t().update, true);
            else A.notice(t().failed(text.length > 200 ? text.slice(0, 200) + '…' : text), true);
        }
        P.switching = false;
        P.key = '';
        const state = await invoke('agent_state').catch(() => null);
        if (state) {
            A.renderMe(state);
            sync(state);
        }
    };

    const items = () => [...$('place-menu').querySelectorAll('[role^=menuitem]:not([disabled])')];
    const focusItem = index => {
        const list = items();
        if (!list.length) return;
        P.index = (index + list.length) % list.length;
        list[P.index].focus();
    };

    const open = () => {
        if (P.open) return;
        P.open = true;
        paint();
        load().then(() => {
            if (!P.open) return;
            const list = items();
            const current = list.findIndex(item => item.getAttribute('aria-checked') === 'true');
            focusItem(current >= 0 ? current : 0);
        });
    };
    const close = (focusButton = false) => {
        if (!P.open) return;
        P.open = false;
        paint();
        if (focusButton) $('place-button')?.focus();
    };

    const menuNode = () => {
        const T = t();
        const rows = [];
        const disabled = busy();
        if (P.update) {
            rows.push(el('p', { class: 'place-note' }, T.update));
        } else if (!P.clouds) {
            rows.push(el('p', { class: 'place-note' }, T.loading));
        } else {
            for (const cloud of P.clouds) {
                const isActive = cloud.id === P.active;
                const name = cloudName(cloud);
                const sub =
                    cloud.kind === 'relay' ? T.mySpaceSub : isActive && P.sites ? T.places(P.sites.sites.length) : '';
                const row = el(
                    'button',
                    {
                        type: 'button',
                        role: 'menuitemradio',
                        class: 'place-cloud',
                        'aria-checked': String(isActive),
                        disabled,
                        onclick: () =>
                            isActive ? close(true) : switchTo('agent_switch_cloud', { cloudId: cloud.id }, name),
                    },
                    el('span', { class: 'place-mark' + (cloud.kind === 'relay' ? ' relay' : '') }, initial(name)),
                    el('span', { class: 'place-text' }, el('strong', {}, name), sub ? el('span', {}, sub) : null),
                    isActive ? check() : null
                );
                row.dataset.tip = isActive ? T.cloudNow : T.cloudTip(name);
                row.dataset.tipSide = 'right';
                rows.push(row);
                if (isActive && P.sites) {
                    for (const site of P.sites.sites) {
                        const here = site.id === P.sites.active;
                        const siteRow = el(
                            'button',
                            {
                                type: 'button',
                                role: 'menuitemradio',
                                class: 'place-site',
                                'aria-checked': String(here),
                                disabled,
                                onclick: () =>
                                    here
                                        ? close(true)
                                        : switchTo('agent_switch_site', { siteId: site.id }, site.name || site.id),
                            },
                            pin(),
                            el('span', { class: 'place-site-name' }, site.name || site.id),
                            here ? el('span', { class: 'place-now' }, T.now) : null
                        );
                        siteRow.dataset.tip = here ? T.siteNow : T.siteTip(site.name || site.id);
                        siteRow.dataset.tipSide = 'right';
                        rows.push(siteRow);
                    }
                }
            }
            rows.push(
                el(
                    'p',
                    { class: 'place-note' + (disabled ? ' warn' : ''), role: disabled ? 'alert' : null },
                    disabled ? T.busy : T.note
                )
            );
        }
        return el('div', { id: 'place-menu', class: 'place-menu', role: 'menu', 'aria-label': T.menu }, rows);
    };

    const paint = () => {
        const slot = $('place');
        if (!slot) return;
        const T = t();
        const state = P.state;
        if (!state?.signedIn || !state.connected) {
            slot.replaceChildren();
            return;
        }
        const cloud = activeCloud();
        const name = cloud ? cloudName(cloud) : state.engine?.cloudName || (P.loading ? T.loading : '—');
        const site = activeSite();
        const button = el(
            'button',
            {
                type: 'button',
                id: 'place-button',
                class: 'place-button',
                disabled: P.switching,
                'aria-haspopup': 'menu',
                'aria-expanded': String(P.open),
                'aria-controls': 'place-menu',
                onclick: () => (P.open ? close() : open()),
                onkeydown: event => {
                    if (event.key === 'ArrowDown' && !P.open) {
                        event.preventDefault();
                        open();
                    }
                },
            },
            el('span', { class: 'place-mark' + (cloud?.kind === 'relay' ? ' relay' : '') }, initial(name)),
            el(
                'span',
                { class: 'place-text' },
                el('strong', {}, name),
                el('span', {}, site?.name || (P.update ? T.place : ''))
            ),
            chevron()
        );
        button.dataset.tip = T.buttonTip;
        const nodes = [button];
        if (P.open) nodes.push(el('div', { class: 'place-scrim', onclick: () => close() }), menuNode());
        const focused = document.activeElement?.closest?.('#place-menu [role^=menuitem]');
        const index = focused ? items().indexOf(focused) : -1;
        slot.replaceChildren(...nodes);
        if (P.open) place();
        if (index >= 0) focusItem(index);
    };

    const place = () => {
        const button = $('place-button');
        const menu = $('place-menu');
        if (!button || !menu) return;
        const box = button.getBoundingClientRect();
        const width = Math.min(300, innerWidth - 16);
        menu.style.width = width + 'px';
        menu.style.left = Math.max(8, Math.min(box.left, innerWidth - width - 8)) + 'px';
        menu.style.top = box.bottom + 6 + 'px';
        menu.style.maxHeight = Math.max(160, innerHeight - box.bottom - 16) + 'px';
    };
    addEventListener('resize', () => P.open && place());

    document.addEventListener('keydown', event => {
        if (!P.open) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopImmediatePropagation();
            close(true);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const list = items();
            const now = list.indexOf(document.activeElement);
            focusItem((now < 0 ? -1 : now) + (event.key === 'ArrowDown' ? 1 : -1));
        } else if (event.key === 'Tab') {
            close();
        }
    });

    window.douPlace = { sync, where, busy: () => P.switching, refresh: () => P.open && paint(), repaint: paint };
})();
