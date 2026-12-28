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

const open = [];
afterEach(() => {
    for (const window of open.splice(0)) window.close();
});

const mount = async profiles => {
    const { window } = new JSDOM(PAGE, { runScripts: 'outside-only', pretendToBeVisual: true });
    open.push(window);
    const listeners = new Map();
    const callbacks = [];
    window.matchMedia = () => ({ matches: false, addEventListener: () => undefined, addListener: () => undefined });
    window.__TAURI_INTERNALS__ = {
        transformCallback: handler => callbacks.push(handler) - 1,
        invoke: async (command, args) => {
            if (command === 'plugin:event|listen') {
                listeners.set(args.event, callbacks[args.handler]);
                return 0;
            }
            if (command === 'studio_profiles') return { profiles };
            if (command === 'agent_language') return { lang: 'en', choice: 'en' };
            return null;
        },
    };
    for (const script of SCRIPTS) window.eval(script);
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await settle();
    await settle();
    const tab = id => window.document.querySelector(`.profile-tab[data-id="${id}"]`);
    return {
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
