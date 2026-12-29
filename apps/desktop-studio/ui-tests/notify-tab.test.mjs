import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { JSDOM } from 'jsdom';

let page;
let render;
beforeEach(async () => {
    page = new JSDOM('<!doctype html><html data-expanded="true"><body><div id="tab"></div></body></html>').window;
    globalThis.window = page;
    globalThis.document = page.document;
    ({ render } = await import(`../ui/studio/tabs/notify.js?run=${Math.random()}`));
});
afterEach(() => {
    page.close();
    delete globalThis.window;
    delete globalThis.document;
});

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

const WARNING = 'Notifications for DoU Studio are off in macOS, so OS notifications do not show.';

const mount = async ({ mode = 'auto', osNotifications = 'on', pushed = {}, lang = 'en' } = {}) => {
    const state = { mode, osNotifications };
    const calls = [];
    const notices = [];
    const callbacks = [];
    const listeners = new Map();
    window.__TAURI_INTERNALS__ = { transformCallback: handler => callbacks.push(handler) - 1 };
    const context = {
        el,
        lang: () => lang,
        notice: text => notices.push(text),
        invoke: async (name, args) => {
            calls.push(name);
            if (name === 'plugin:event|listen') listeners.set(args.event, callbacks[args.handler]);
            if (name === 'studio_get') {
                return { state: { notify: { mode: state.mode } }, osNotifications: state.osNotifications };
            }
            if (name === 'studio_events') return { events: [] };
            if (name === 'studio_push') return pushed;
            return null;
        },
    };
    const container = document.getElementById('tab');
    await render(container, context);
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const button = text => [...container.querySelectorAll('button')].find(node => node.textContent === text);
    return {
        state,
        calls,
        notices,
        container,
        button,
        redraw: () => render(container, context),
        warned: () => container.textContent.includes(WARNING),
        click: async text => {
            button(text).click();
            await settle();
        },
        comeBack: async () => {
            listeners.get('tauri://focus')({ payload: null });
            await settle();
        },
    };
};

test('auto and os warn when macOS notifications are off, with a button to System Settings', async () => {
    for (const mode of ['auto', 'os']) {
        const tab = await mount({ mode, osNotifications: 'off' });
        assert.ok(tab.warned(), mode);
        await tab.click('Open System Settings');
        assert.ok(tab.calls.includes('studio_notification_settings'));
    }
});

test('the other modes and the other settings do not warn', async () => {
    for (const [mode, osNotifications] of [
        ['inapp', 'off'],
        ['off', 'off'],
        ['auto', 'on'],
        ['os', 'on'],
        ['auto', 'unknown'],
        ['os', 'unknown'],
        ['os', undefined],
    ]) {
        const tab = await mount({ mode, osNotifications });
        assert.equal(tab.warned(), false, `${mode} ${osNotifications}`);
        assert.equal(tab.button('Open System Settings'), undefined);
    }
});

const send = async pushed => {
    const tab = await mount({ mode: 'os', osNotifications: pushed.osNotifications, pushed });
    const title = tab.container.querySelector('input');
    title.value = 'Alex';
    title.dispatchEvent(new window.Event('input'));
    await tab.click('Send');
    return tab.notices;
};

test('the text after a send says that macOS hides it only when the setting is off', async () => {
    assert.deepEqual(await send({ delivered: 'os', osNotifications: 'off' }), [
        'Sent as an OS notification, but notifications are off in macOS',
    ]);
    assert.deepEqual(await send({ delivered: 'os', osNotifications: 'on' }), ['Sent as an OS notification']);
    assert.deepEqual(await send({ delivered: 'os', osNotifications: 'unknown' }), ['Sent as an OS notification']);
    assert.deepEqual(await send({ delivered: 'inapp' }), ['Sent as an in-app banner']);
});

test('coming back to the window reads the setting again and leaves the field being typed in alone', async () => {
    const tab = await mount({ osNotifications: 'off' });
    const title = tab.container.querySelector('input');
    title.focus();
    title.value = 'half a tit';
    title.dispatchEvent(new window.Event('input'));
    tab.state.osNotifications = 'on';
    await tab.comeBack();
    assert.equal(tab.warned(), false);
    assert.equal(tab.container.querySelector('input'), title);
    assert.equal(document.activeElement, title);
    assert.equal(title.value, 'half a tit');
    tab.state.osNotifications = 'off';
    await tab.comeBack();
    assert.ok(tab.warned());
});

test('coming back with the same setting keeps the focus on the settings button', async () => {
    const tab = await mount({ osNotifications: 'off' });
    const button = tab.button('Open System Settings');
    button.focus();
    await tab.comeBack();
    assert.ok(tab.calls.filter(name => name === 'studio_get').length > 1);
    assert.equal(document.activeElement, button);
});

test('one listener serves every draw, and a tab that left the page is not read again', async () => {
    const tab = await mount({ osNotifications: 'off' });
    await tab.redraw();
    await tab.redraw();
    assert.equal(tab.calls.filter(name => name === 'plugin:event|listen').length, 1);
    const reads = () => tab.calls.filter(name => name === 'studio_get').length;
    const drawn = reads();
    await tab.comeBack();
    assert.equal(reads(), drawn + 1);
    tab.container.replaceChildren();
    await tab.comeBack();
    assert.equal(reads(), drawn + 1);
});

test('the Korean texts', async () => {
    const tab = await mount({ osNotifications: 'off', lang: 'ko' });
    assert.ok(tab.container.textContent.includes('macOS에서 DoU Studio 알림이 꺼져 있다. OS 알림이 보이지 않는다.'));
    assert.ok(tab.button('시스템 설정 열기'));
});
