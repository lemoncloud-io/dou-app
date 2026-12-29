import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { JSDOM } from 'jsdom';

const SCRIPT = readFileSync(new URL('../src-tauri/src/studio/input.js', import.meta.url), 'utf8');

const page = (body, url = 'https://dou.chatic.io/home') => {
    const dom = new JSDOM(`<!DOCTYPE html><body>${body}</body>`, { url, runScripts: 'outside-only' });
    const { window } = dom;
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        const hidden = this.hasAttribute('data-hidden') || this.closest('[data-hidden]');
        const size = hidden ? 0 : 20;
        return { left: 1, top: 1, right: 1 + size, bottom: 1 + size, width: size, height: size, x: 1, y: 1 };
    };
    const styleOf = window.getComputedStyle.bind(window);
    window.getComputedStyle = el => {
        const style = styleOf(el);
        return new Proxy(style, { get: (base, key) => (key === 'opacity' ? base.opacity || '1' : base[key]) });
    };
    window.HTMLElement.prototype.scrollIntoView = () => undefined;
    window.document.elementFromPoint = () => null;
    window.document.execCommand = () => false;
    window.CSS = { escape: text => text };
    window.PointerEvent = class extends window.MouseEvent {};
    return window;
};

const call = (window, method, params = {}, refFrom = 1) =>
    new Promise(resolve => {
        window.__TAURI_INTERNALS__ = {
            invoke: async (_command, { reply }) => resolve(JSON.parse(JSON.stringify(reply))),
        };
        const head = [
            `const ID = "t";`,
            `const METHOD = ${JSON.stringify(method)};`,
            `const PARAMS = ${JSON.stringify(params)};`,
            `const DEADLINE = ${Date.now() + 10_000};`,
            `const REF_FROM = ${refFrom};`,
        ].join('\n');
        window.eval(`(() => {\n${head}\n${SCRIPT}\n})();`);
    });

const clicks = window => {
    const seen = [];
    window.document.addEventListener('click', event => seen.push(event.target.closest('[id]')?.id));
    return seen;
};

test('role and name pick the exact name over a partial one', async () => {
    const window = page('<button id="a">Send later</button><button id="b">Send</button>');
    const seen = clicks(window);
    const reply = await call(window, 'page.click', { target: { role: 'button', name: 'Send' } });
    assert.equal(reply.ok, true, reply.message);
    assert.deepEqual(seen, ['b']);
    const partial = await call(window, 'page.click', { target: { role: 'button', name: 'later' } });
    assert.equal(partial.ok, true, partial.message);
    assert.deepEqual(seen, ['b', 'a']);
});

test('two matches are ambiguous with refs and nothing is clicked', async () => {
    const window = page('<button id="a">Reply</button><button id="b">Reply</button><a id="c" href="/x">Reply</a>');
    const seen = clicks(window);
    for (const target of [{ role: 'button', name: 'Reply' }, { text: 'Reply' }, { selector: 'button' }]) {
        const reply = await call(window, 'page.click', { target });
        assert.equal(reply.ok, false, JSON.stringify(target));
        assert.equal(reply.code, 'ambiguous');
        assert.ok(reply.candidates.length >= 2);
        assert.ok(reply.candidates.every(item => /^e\d+$/.test(item.ref)));
    }
    assert.deepEqual(seen, []);
    const many = page(Array.from({ length: 14 }, (_, n) => `<button id="b${n}">Go</button>`).join(''));
    const reply = await call(many, 'page.click', { target: { role: 'button', name: 'Go' } });
    assert.equal(reply.candidates.length, 10);
    assert.match(reply.message, /^14 visible elements match button "Go"/);
});

test('names come from aria-labelledby, aria-label, a label, placeholder, title and alt', async () => {
    const window = page(`
        <span id="l1">Room</span><span id="l2">name</span>
        <input id="a" aria-labelledby="l1 l2" placeholder="ignored">
        <label for="b">Email</label><input id="b">
        <label>Nickname <input id="c"></label>
        <input id="d" placeholder="Search">
        <button id="e" title="Close"><svg></svg></button>
        <a id="f" href="/p"><img alt="Profile"></a>
        <button id="g" aria-label="Menu">≡</button>
    `);
    const cases = [
        ['textbox', 'Room name', 'a'],
        ['textbox', 'Email', 'b'],
        ['textbox', 'Nickname', 'c'],
        ['textbox', 'Search', 'd'],
        ['button', 'Close', 'e'],
        ['link', 'Profile', 'f'],
        ['button', 'Menu', 'g'],
    ];
    for (const [role, name, id] of cases) {
        const reply = await call(window, 'page.query', { target: { role, name }, limit: 1 });
        assert.equal(reply.ok, true, `${role} ${name}: ${reply.message}`);
        assert.equal(reply.result.target.label ?? reply.result.target.text, name);
        assert.equal(window.document.getElementById(id).id, id);
        assert.equal(reply.result.target.selector, `#${id}`);
    }
    const byText = await call(window, 'page.type', { target: { text: 'Email' }, text: 'a@b.c' });
    assert.equal(byText.ok, true, byText.message);
    assert.equal(window.document.getElementById('b').value, 'a@b.c');
});

test('describe carries refs and states and never a password value', async () => {
    const window = page(`
        <input id="a" type="checkbox" checked>
        <div id="b" role="switch" aria-checked="false">Mute</div>
        <button id="c" aria-expanded="true" aria-pressed="mixed">More</button>
        <div id="d" role="tab" aria-selected="true">Chats</div>
        <button id="e" disabled>Off</button>
        <input id="f" value="hello">
        <input id="g" type="password" value="secret">
    `);
    const reply = await call(window, 'page.query');
    assert.equal(reply.ok, true, reply.message);
    const by = Object.fromEntries(reply.result.elements.map(item => [item.selector, item]));
    assert.equal(by['#a'].checked, true);
    assert.equal(by['#b'].checked, false);
    assert.equal(by['#c'].expanded, true);
    assert.equal(by['#c'].pressed, 'mixed');
    assert.equal(by['#d'].selected, true);
    assert.equal(by['#e'].disabled, true);
    assert.equal(by['#f'].value, 'hello');
    assert.equal(by['#g'].value, undefined);
    assert.equal(by['#g'].text, '');
    assert.ok(!JSON.stringify(reply).includes('secret'));
    const refs = reply.result.elements.map(item => item.ref);
    assert.equal(new Set(refs).size, refs.length);
    assert.ok(refs.every(ref => /^e\d+$/.test(ref)));
});

test('a ref clicks its element until it leaves the page, then it is stale', async () => {
    const window = page('<button id="a">One</button><button id="b">Two</button>');
    const seen = clicks(window);
    const listed = await call(window, 'page.query');
    const two = listed.result.elements.find(item => item.text === 'Two').ref;
    const again = await call(window, 'page.query');
    assert.equal(again.result.elements.find(item => item.text === 'Two').ref, two);
    assert.equal((await call(window, 'page.click', { target: { ref: two } })).ok, true);
    assert.deepEqual(seen, ['b']);
    window.document.getElementById('b').remove();
    const stale = await call(window, 'page.click', { target: { ref: two } });
    assert.equal(stale.code, 'stale_ref');
    const unknown = await call(window, 'page.click', { target: { ref: 'e999' } });
    assert.equal(unknown.code, 'stale_ref');
});

test('refs start at the floor the shell passes and report the next one', async () => {
    const window = page('<button>One</button>');
    const reply = await call(window, 'page.query', {}, 40);
    assert.equal(reply.result.elements[0].ref, 'e40');
    assert.equal(reply.refNext, 41);
    const table = Object.getOwnPropertySymbols(window)
        .filter(key => key.description === 'dou.studio.page.refs')
        .map(key => window[key]);
    assert.equal(table.length, 1);
    assert.deepEqual(Object.keys(table[0]).sort(), ['byElement', 'byRef', 'doc', 'next']);
});

test('expect answers ok and actual, counts and refuses a missing or ambiguous target', async () => {
    const window = page(`
        <div id="a" role="switch" aria-checked="false">Mute</div>
        <input id="b" value="draft">
        <li>x</li><li>y</li>
    `);
    const off = await call(window, 'page.expect', {
        target: { role: 'switch', name: 'Mute' },
        expect: { checked: true },
    });
    assert.equal(off.ok, true);
    assert.equal(off.result.ok, false);
    assert.equal(off.result.actual.checked, false);
    assert.equal(off.result.actual.enabled, true);
    const value = await call(window, 'page.expect', { target: { selector: '#b' }, expect: { value: 'draft' } });
    assert.equal(value.result.ok, true);
    const count = await call(window, 'page.expect', { target: { selector: 'li' }, expect: { count: 2 } });
    assert.deepEqual(count.result, { ok: true, actual: { count: 2 } });
    const gone = await call(window, 'page.expect', { target: { text: 'Nope' }, expect: { count: 0 } });
    assert.equal(gone.result.ok, true);
    const missing = await call(window, 'page.expect', { target: { text: 'Nope' }, expect: { visible: true } });
    assert.equal(missing.code, 'not_found');
    const many = await call(window, 'page.expect', { target: { selector: 'li' }, expect: { text: 'x' } });
    assert.equal(many.code, 'ambiguous');
    window.document.getElementById('a').setAttribute('aria-checked', 'true');
    const on = await call(window, 'page.expect', {
        target: { role: 'switch', name: 'Mute' },
        expect: { checked: true },
    });
    assert.equal(on.result.ok, true);
});

test('navigate pushes the path and tells the router with popstate', async () => {
    const window = page('<main></main>');
    window.history.replaceState({ usr: null, key: 'default', idx: 0 }, '');
    const heard = [];
    window.addEventListener('popstate', event => heard.push([window.location.pathname, event.state?.idx]));
    const reply = await call(window, 'page.navigate', { path: '/mypage/settings?tab=1' });
    assert.equal(reply.ok, true, reply.message);
    assert.deepEqual(reply.result, { path: '/mypage/settings?tab=1' });
    assert.deepEqual(heard, [['/mypage/settings', 1]]);
    assert.equal(window.location.origin, 'https://dou.chatic.io');
    const away = await call(window, 'page.navigate', { path: '//evil.test/x' });
    assert.equal(away.code, 'bad_params');
    assert.equal(window.location.origin, 'https://dou.chatic.io');
});

test('an empty text with clear empties the field and the app sees one input event', async () => {
    for (const body of [
        '<input id="f" value="old">',
        '<textarea id="f">old</textarea>',
        '<div id="f" contenteditable="true"><p>old</p></div>',
    ]) {
        const window = page(body);
        const field = window.document.getElementById('f');
        Object.defineProperty(window.HTMLElement.prototype, 'isContentEditable', {
            get() {
                return this.hasAttribute('contenteditable');
            },
        });
        Object.defineProperty(field, 'innerText', { get: () => field.textContent });
        const seen = [];
        for (const name of ['beforeinput', 'input']) {
            field.addEventListener(name, event => seen.push([name, event.inputType, event.data]));
        }
        const params = { target: { selector: '#f' }, text: '', clear: true };
        const reply = await call(window, 'page.type', params);
        assert.equal(reply.ok, true, reply.message);
        assert.equal(reply.result.typed, 0);
        assert.equal(reply.result.value, '');
        assert.equal(field.value ?? field.textContent, '', body);
        const once = [
            ['beforeinput', 'deleteContentBackward', null],
            ['input', 'deleteContentBackward', null],
        ];
        assert.deepEqual(seen, once);
        const again = await call(window, 'page.type', params);
        assert.equal(again.ok, true, again.message);
        assert.deepEqual(seen, once);
    }
});

test('an editor that puts the deleted text back is emptied through its own beforeinput', async () => {
    const window = page('<div id="f" contenteditable="true"><p>old</p></div>');
    const field = window.document.getElementById('f');
    Object.defineProperty(window.HTMLElement.prototype, 'isContentEditable', { get: () => true });
    Object.defineProperty(field, 'innerText', { get: () => field.textContent });
    window.document.execCommand = () => true;
    const seen = [];
    field.addEventListener('beforeinput', event => {
        event.preventDefault();
        seen.push([event.inputType, String(window.getSelection())]);
        field.textContent = '';
    });
    const reply = await call(window, 'page.type', { target: { selector: '#f' }, text: '', clear: true });
    assert.equal(reply.ok, true, reply.message);
    assert.equal(reply.result.value, '');
    assert.deepEqual(seen, [['deleteContentBackward', 'old']]);
});

test('a field the delete command empties gets no second event, even when the app refills it', async () => {
    for (const refill of ['', '+82 ']) {
        const window = page('<input id="f" value="old">');
        const field = window.document.getElementById('f');
        window.document.execCommand = command => {
            assert.equal(command, 'delete');
            field.value = '';
            field.dispatchEvent(new window.InputEvent('input', { inputType: 'deleteContentBackward' }));
            return true;
        };
        const seen = [];
        field.addEventListener('input', () => {
            seen.push('input');
            field.value = refill;
        });
        field.addEventListener('change', () => seen.push('change'));
        const reply = await call(window, 'page.type', { target: { selector: '#f' }, text: '', clear: true });
        assert.equal(reply.ok, true, reply.message);
        assert.equal(field.value, refill);
        assert.deepEqual(seen, ['input']);
    }
});

test('blank lines in an editor are not an empty field', async () => {
    const window = page('<div id="f" contenteditable="true"></div>');
    const field = window.document.getElementById('f');
    let lines = '\n\n\n';
    Object.defineProperty(window.HTMLElement.prototype, 'isContentEditable', { get: () => true });
    Object.defineProperty(field, 'innerText', { get: () => lines });
    let deletes = 0;
    window.document.execCommand = () => {
        deletes += 1;
        lines = '\n';
        return true;
    };
    const params = { target: { selector: '#f' }, text: '', clear: true };
    assert.equal((await call(window, 'page.type', params)).ok, true);
    assert.equal((await call(window, 'page.type', params)).ok, true);
    assert.equal(deletes, 1);
});
