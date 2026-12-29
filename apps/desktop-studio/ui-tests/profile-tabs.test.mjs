import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { JSDOM } from 'jsdom';

const read = path => readFileSync(new URL(`../ui/studio/${path}`, import.meta.url), 'utf8');

const PAGE = read('index.html').replace(/<script[^>]*><\/script>/g, '');
const SCRIPTS = [
    'theme.js',
    'agent/agent.js',
    'agent/confirm.js',
    'agent/place.js',
    'agent/logout.js',
    'studio.js',
].map(read);

const profile = (id, extra = {}) => ({
    id,
    dir: `/home/.dou/${id}`,
    name: id,
    color: '#336699',
    focused: false,
    shown: false,
    closable: true,
    unread: 0,
    badge: 0,
    stage: 'prod',
    loopback: false,
    ...extra,
});

const layout = (ids, direction = 'grid') => ({
    expanded: false,
    stage: { x: 0, y: 0, width: 1200, height: 800 },
    panes: ids.map((id, at) => ({
        id,
        color: '#336699',
        focused: at === 0,
        area: { x: at * 300, y: 0, width: 300, height: 800 },
    })),
    arrangement: { preset: 'grid', direction, weights: ids.map(() => 1) },
});

const open = [];
afterEach(() => {
    for (const window of open.splice(0)) window.close();
});

const mount = async profiles => {
    const { window } = new JSDOM(PAGE, { runScripts: 'outside-only', pretendToBeVisual: true });
    open.push(window);
    const listeners = new Map();
    const callbacks = [];
    const sent = [];
    window.matchMedia = () => ({ matches: false, addEventListener: () => undefined, addListener: () => undefined });
    window.__TAURI_INTERNALS__ = {
        transformCallback: handler => callbacks.push(handler) - 1,
        invoke: async (command, args) => {
            sent.push({ command, args });
            if (command === 'plugin:event|listen') {
                listeners.set(args.event, callbacks[args.handler]);
                return 0;
            }
            if (command === 'studio_profiles') return { profiles };
            if (command === 'agent_language') return { lang: 'en', choice: 'en' };
            if (command === 'agent_set_language') return { lang: args.choice, choice: args.choice };
            return null;
        },
    };
    for (const script of SCRIPTS) window.eval(script);
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await settle();
    await settle();
    const tab = id => window.document.querySelector(`.profile-tab[data-id="${id}"]`);
    const head = id => window.document.querySelector(`.pane-head[data-id="${id}"]`);
    const main = window.document.getElementById('main-unread');
    return {
        window,
        calls: name => sent.filter(({ command }) => command === name).map(({ args }) => args),
        layout: (...ids) => {
            listeners.get('studio-layout')({ payload: layout(ids) });
        },
        row: (...ids) => {
            listeners.get('studio-layout')({ payload: layout(ids, 'row') });
        },
        korean: async () => {
            window.document.getElementById('settings-button').click();
            [...window.document.querySelectorAll('#settings button')]
                .find(node => node.textContent === '한국어')
                .click();
            await settle();
        },
        head,
        headCount: id => head(id).querySelector('.pane-title .profile-unread')?.textContent ?? null,
        headLabel: id => head(id).querySelector('.pane-title').getAttribute('aria-label'),
        mainCount: () => (main.hidden ? null : main.textContent),
        mainLabel: () => main.getAttribute('aria-label'),
        count: id => tab(id).querySelector('.profile-unread')?.textContent ?? null,
        label: id => tab(id).getAttribute('aria-label'),
        list: rows => listeners.get('studio-profiles')({ payload: { profiles: rows } }),
    };
};

test('a tab shows the badge of its profile, on screen or not', async () => {
    const tabs = await mount([
        profile('prod', { focused: true, shown: true, badge: 3 }),
        profile('prod-2', { shown: true, badge: 12 }),
        profile('prod-3', { badge: 5 }),
    ]);
    assert.equal(tabs.count('prod'), '3');
    assert.equal(tabs.count('prod-2'), '12');
    assert.equal(tabs.count('prod-3'), '5');
    assert.match(tabs.label('prod'), /3 unread/);
});

test('a tab with nothing unread shows no count', async () => {
    const tabs = await mount([
        profile('prod', { focused: true, shown: true, badge: 0, unread: 4 }),
        profile('prod-2', { badge: 0 }),
    ]);
    assert.equal(tabs.count('prod'), null);
    assert.equal(tabs.count('prod-2'), null);
    assert.doesNotMatch(tabs.label('prod'), /unread/);
});

test('a count above 99 reads 99+', async () => {
    const tabs = await mount([
        profile('prod', { focused: true, shown: true, badge: 100 }),
        profile('prod-2', { badge: 99 }),
    ]);
    assert.equal(tabs.count('prod'), '99+');
    assert.equal(tabs.count('prod-2'), '99');
});

test('a profile off screen shows the larger of its badge and the notifications kept for it', async () => {
    const tabs = await mount([
        profile('prod', { focused: true, shown: true }),
        profile('prod-2', { badge: 2, unread: 6 }),
        profile('prod-3', { badge: 8, unread: 1 }),
    ]);
    assert.equal(tabs.count('prod-2'), '6');
    assert.equal(tabs.count('prod-3'), '8');
});

test('the tabs follow a new listing', async () => {
    const tabs = await mount([profile('prod', { focused: true, shown: true }), profile('prod-2', { shown: true })]);
    assert.equal(tabs.count('prod-2'), null);
    tabs.list([profile('prod', { focused: true, shown: true }), profile('prod-2', { shown: true, badge: 7 })]);
    assert.equal(tabs.count('prod-2'), '7');
});

const FOUR = ['prod', 'prod-2', 'prod-3', 'prod-4'];
const four = badges => FOUR.map((id, at) => profile(id, { focused: at === 0, shown: true, badge: badges[at] }));

test('each pane head shows the count of its own profile, right after the name', async () => {
    const tabs = await mount(four([3, 0, 120, 99]));
    tabs.layout(...FOUR);
    assert.deepEqual(FOUR.map(tabs.headCount), ['3', null, '99+', '99']);
    const parts = [...tabs.head('prod').querySelector('.pane-title').children].map(node => node.className);
    assert.deepEqual(parts, ['profile-dot', 'pane-name', 'profile-unread']);
    assert.match(tabs.headLabel('prod-3'), /120 unread/);
    assert.doesNotMatch(tabs.headLabel('prod-2'), /unread/);
    assert.equal(tabs.mainCount(), null);
});

test('the pane heads and the tabs follow a new listing together', async () => {
    const tabs = await mount(four([0, 0, 0, 0]));
    tabs.layout(...FOUR);
    tabs.list(four([0, 5, 1, 0]));
    assert.deepEqual(FOUR.map(tabs.headCount), [null, '5', '1', null]);
    assert.deepEqual(FOUR.map(tabs.count), [null, '5', '1', null]);
    tabs.list(four([0, 0, 1, 0]));
    assert.deepEqual(FOUR.map(tabs.headCount), [null, null, '1', null]);
    assert.deepEqual(FOUR.map(tabs.count), [null, null, '1', null]);
});

test('with one pane the title bar shows the count before the frame size', async () => {
    const tabs = await mount([profile('prod', { focused: true, shown: true, badge: 120 })]);
    tabs.layout('prod');
    assert.equal(tabs.mainCount(), '99+');
    assert.equal(tabs.mainLabel(), '120 unread');
    assert.equal(tabs.window.document.getElementById('main-unread').nextElementSibling.id, 'device-size');
    tabs.list([profile('prod', { focused: true, shown: true, badge: 0 })]);
    assert.equal(tabs.mainCount(), null);
    assert.equal(tabs.mainLabel(), null);
});

test('with one pane of several profiles the title bar counts the one on screen', async () => {
    const tabs = await mount([
        profile('prod', { focused: true, shown: true, badge: 2 }),
        profile('prod-2', { badge: 8 }),
    ]);
    tabs.layout('prod');
    assert.equal(tabs.mainCount(), '2');
    tabs.layout('prod', 'prod-2');
    assert.equal(tabs.mainCount(), null);
});

test('a new count changes the heads in place, so a press that is under way still lands', async () => {
    const tabs = await mount(four([0, 0, 0, 2]));
    tabs.layout(...FOUR);
    const buttons = [...tabs.window.document.querySelectorAll('.pane-head button')];
    tabs.list(four([1, 0, 3, 0]));
    const after = [...tabs.window.document.querySelectorAll('.pane-head button')];
    assert.equal(after.length, buttons.length);
    assert.ok(after.every((button, at) => button === buttons[at]));
    assert.deepEqual(FOUR.map(tabs.headCount), ['1', null, '3', null]);
    assert.match(tabs.headLabel('prod-3'), /3 unread/);
});

test('heads drawn again for a new layout keep the focus on the same button of the same profile', async () => {
    const tabs = await mount(four([0, 0, 0, 0]));
    const { document } = tabs.window;
    for (const index of [0, 1, 2, 3]) {
        tabs.layout(...FOUR);
        const before = tabs.head('prod-3').querySelectorAll('button')[index];
        before.focus();
        tabs.layout('prod-3', 'prod-2', 'prod', 'prod-4');
        const after = tabs.head('prod-3').querySelectorAll('button')[index];
        assert.notEqual(after, before);
        assert.equal(document.activeElement, after);
    }
});

test('the heads follow a new count while a divider is dragged, and a release puts the divider in its place', async () => {
    const tabs = await mount(four([0, 0, 0, 0]));
    tabs.row(...FOUR);
    const { window } = tabs;
    const handle = window.document.querySelector('.pane-divider');
    handle.setPointerCapture = () => undefined;
    handle.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 300 }));
    tabs.list(four([0, 6, 0, 0]));
    assert.equal(tabs.headCount('prod-2'), '6');
    assert.equal(window.document.querySelector('.pane-divider'), handle);
    handle.style.left = '340px';
    window.dispatchEvent(new window.MouseEvent('pointerup', { clientX: 340 }));
    const settled = window.document.querySelector('.pane-divider');
    assert.notEqual(settled, handle);
    assert.equal(settled.style.left, '296px');
});

test('a language change reaches the heads and the title bar', async () => {
    const tabs = await mount(four([4, 0, 0, 0]));
    tabs.layout(...FOUR);
    await tabs.korean();
    assert.match(tabs.headLabel('prod'), /안 읽음 4건/);
    assert.match(tabs.head('prod').querySelector('.pane-action').getAttribute('aria-label'), /[가-힣]/);
    tabs.layout('prod');
    assert.equal(tabs.mainLabel(), '안 읽음 4건');
});

test('a tab dragged over a pane head can still be dropped there after a new layout', async () => {
    const tabs = await mount(four([0, 0, 0, 0]));
    tabs.layout(...FOUR);
    const { window } = tabs;
    const pointer = (type, clientX) => new window.MouseEvent(type, { bubbles: true, button: 0, clientX, clientY: 10 });
    window.document.elementFromPoint = () => tabs.head('prod-3');
    window.document.querySelector('.profile-tab[data-id="prod"]').dispatchEvent(pointer('pointerdown', 0));
    window.dispatchEvent(pointer('pointermove', 50));
    assert.equal(tabs.head('prod-3').dataset.dropTarget, 'true');
    const marked = tabs.head('prod-3');
    tabs.row(...FOUR);
    assert.notEqual(tabs.head('prod-3'), marked);
    assert.equal(tabs.head('prod-3').dataset.dropTarget, 'true');
    window.dispatchEvent(pointer('pointerup', 50));
    assert.equal(tabs.head('prod-3').dataset.dropTarget, undefined);
    assert.deepEqual(
        tabs.calls('studio_split_set').map(({ ids }) => ids.join()),
        ['prod-3,prod-2,prod,prod-4']
    );
});
