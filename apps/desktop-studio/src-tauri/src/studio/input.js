const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
if (!invoke) return;
const REF_KEY = 'dou.studio.page.refs';
const refTable = () => {
    const key = Object.getOwnPropertySymbols(window).find(symbol => symbol.description === REF_KEY);
    const kept = key && window[key];
    if (kept && kept.doc.deref() === document) {
        kept.next = Math.max(kept.next, REF_FROM);
        return kept;
    }
    const table = { doc: new WeakRef(document), next: REF_FROM, byRef: new Map(), byElement: new WeakMap() };
    Object.defineProperty(window, key || Symbol(REF_KEY), { value: table, configurable: true });
    return table;
};
const REFS = refTable();
const answer = reply =>
    invoke('page_reply', { id: ID, reply: { ...reply, refNext: REFS.next } }).catch(() => undefined);
const failure = (code, message) => Object.assign(new Error(message), { code });
const TEXT_MAX = 120;
const later = ms => new Promise(resolve => setTimeout(resolve, ms));
const clip = text => {
    const flat = String(text || '')
        .replace(/\s+/g, ' ')
        .trim();
    return flat.length > TEXT_MAX ? `${flat.slice(0, TEXT_MAX - 1)}…` : flat;
};
const boxOf = el => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
};
const sized = el => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) !== 0;
};
const onScreen = el => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
};
const visible = el => sized(el) && onScreen(el);
const INTERACTIVE =
    'a[href], button, input, textarea, select, summary, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [role="textbox"], [role="combobox"], [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
const IMPLICIT = {
    A: 'link',
    BUTTON: 'button',
    TEXTAREA: 'textbox',
    SELECT: 'combobox',
    IMG: 'img',
    LI: 'listitem',
    UL: 'list',
    OL: 'list',
    NAV: 'navigation',
    MAIN: 'main',
    DIALOG: 'dialog',
    H1: 'heading',
    H2: 'heading',
    H3: 'heading',
    H4: 'heading',
    H5: 'heading',
    H6: 'heading',
    SUMMARY: 'button',
    LABEL: 'label',
};
const NAME_FROM_CONTENT = [
    'button',
    'link',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'treeitem',
    'heading',
    'checkbox',
    'radio',
    'switch',
];
const roleOf = el => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit;
    if (el.tagName === 'INPUT') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'checkbox' || type === 'radio') return type;
        if (type === 'button' || type === 'submit' || type === 'reset') return 'button';
        return 'textbox';
    }
    if (el.isContentEditable) return 'textbox';
    if (el.tagName === 'A' && !el.hasAttribute('href')) return 'generic';
    return IMPLICIT[el.tagName] || (getComputedStyle(el).cursor === 'pointer' ? 'clickable' : 'generic');
};
const secret = el => el.tagName === 'INPUT' && el.type === 'password';
const shownText = el => el.innerText || el.textContent || '';
const labelledBy = el => {
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    return ids
        .map(id => document.getElementById(id))
        .filter(Boolean)
        .map(shownText)
        .join(' ');
};
const labelsOf = el => (el.labels ? Array.from(el.labels).map(shownText).join(' ') : '');
const labelOf = el =>
    clip(
        labelledBy(el) ||
            el.getAttribute('aria-label') ||
            labelsOf(el) ||
            el.getAttribute('placeholder') ||
            el.getAttribute('title') ||
            el.getAttribute('alt') ||
            ''
    );
const fieldValue = el => (secret(el) ? '' : el.value);
const textOf = el => clip(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? fieldValue(el) : shownText(el));
const nameOf = el => {
    const label = labelOf(el);
    if (label) return label;
    if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type)) return clip(el.value);
    if (!NAME_FROM_CONTENT.includes(roleOf(el))) return '';
    const shown = clip(shownText(el));
    if (shown) return shown;
    return clip(
        Array.from(el.querySelectorAll('img[alt], [aria-label]'))
            .map(inner => inner.getAttribute('aria-label') || inner.getAttribute('alt'))
            .join(' ')
    );
};
const REFS_MAX = 5000;
const forgetGone = () => {
    for (const [ref, weak] of REFS.byRef) {
        const el = weak.deref();
        if (!el || !el.isConnected) REFS.byRef.delete(ref);
    }
};
const refOf = el => {
    const known = REFS.byElement.get(el);
    if (known && REFS.byRef.get(known)?.deref() === el) return known;
    if (REFS.byRef.size >= REFS_MAX) forgetGone();
    const ref = `e${REFS.next++}`;
    REFS.byRef.set(ref, new WeakRef(el));
    REFS.byElement.set(el, ref);
    return ref;
};
const byRef = ref => {
    const el = REFS.byRef.get(ref)?.deref();
    if (!el || !el.isConnected || el.ownerDocument !== document) {
        REFS.byRef.delete(ref);
        throw failure(
            'stale_ref',
            `${ref} is not on this page any more (or the page was reloaded); read page_query again for a fresh ref`
        );
    }
    return el;
};
const tri = value => (value === 'true' ? true : value === 'false' ? false : value === 'mixed' ? 'mixed' : undefined);
const isField = el =>
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(el.type));
const stateOf = el => {
    const out = {};
    const native = el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio');
    const checked = native ? (el.indeterminate ? 'mixed' : el.checked) : tri(el.getAttribute('aria-checked'));
    if (checked !== undefined) out.checked = checked;
    const details = el.tagName === 'SUMMARY' && el.parentElement && el.parentElement.tagName === 'DETAILS';
    const expanded = details ? el.parentElement.open : tri(el.getAttribute('aria-expanded'));
    if (expanded !== undefined) out.expanded = expanded;
    const selected = el.tagName === 'OPTION' ? el.selected : tri(el.getAttribute('aria-selected'));
    if (selected !== undefined) out.selected = selected;
    const pressed = tri(el.getAttribute('aria-pressed'));
    if (pressed !== undefined) out.pressed = pressed;
    if (el.disabled === true || el.getAttribute('aria-disabled') === 'true' || el.matches(':disabled')) {
        out.disabled = true;
    }
    if (isField(el) && !secret(el)) out.value = clip(el.value);
    return out;
};
const hintOf = el => {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const test = el.getAttribute('data-testid');
    if (test) return `[data-testid="${CSS.escape(test)}"]`;
    return undefined;
};
const describe = el => {
    const out = { ref: refOf(el), role: roleOf(el), tag: el.tagName.toLowerCase(), text: textOf(el), rect: boxOf(el) };
    const label = nameOf(el);
    if (label && label !== out.text) out.label = label;
    const hint = hintOf(el);
    if (hint) out.selector = hint;
    if (el === document.activeElement) out.focused = true;
    return { ...out, ...stateOf(el) };
};
const ownText = el => [labelOf(el), textOf(el)];
const actionable = el => el.closest(INTERACTIVE) || el;
const deepest = list => list.filter(el => !list.some(other => other !== el && el.contains(other)));
const labelled = el => (el.tagName === 'LABEL' && el.control ? el.control : el);
const distinct = list => {
    const seen = new Set();
    return list.map(labelled).filter(el => {
        const key = actionable(el);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};
const CANDIDATES_MAX = 10;
const single = (list, what) => {
    if (list.length === 1) return list[0];
    if (!list.length) throw failure('not_found', `no visible element matches ${what}`);
    const shown = list.slice(0, CANDIDATES_MAX).map(describe);
    const error = failure(
        'ambiguous',
        `${list.length} visible elements match ${what}, so nothing was done; pass one of their refs, or a narrower role and name or selector. Candidates: ${JSON.stringify(shown)}`
    );
    error.candidates = shown;
    throw error;
};
const elements = () => {
    const found = [];
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
        if (node instanceof HTMLElement && sized(node)) found.push(node);
    }
    return found;
};
const narrowest = (exact, partial) => {
    const sure = distinct(deepest(exact));
    return sure.length ? sure : distinct(deepest(partial));
};
const byText = wanted => {
    const needle = clip(wanted);
    if (!needle) throw failure('bad_target', 'target text is empty');
    const exact = [];
    const partial = [];
    for (const node of elements()) {
        const words = ownText(node);
        if (words.includes(needle)) exact.push(node);
        else if (words.some(word => word.includes(needle))) partial.push(node);
    }
    return narrowest(exact, partial);
};
const byRole = (role, name) => {
    const matching = elements().filter(el => roleOf(el) === role);
    if (typeof name !== 'string') return distinct(deepest(matching));
    const needle = clip(name);
    const lower = needle.toLowerCase();
    const exact = [];
    const partial = [];
    for (const el of matching) {
        const own = nameOf(el);
        if (own === needle) exact.push(el);
        else if (own.toLowerCase().includes(lower)) partial.push(el);
    }
    return narrowest(exact, partial);
};
const bySelector = selector => {
    let list;
    try {
        list = Array.from(document.querySelectorAll(selector));
    } catch (error) {
        throw failure('bad_target', `not a CSS selector: ${error.message}`);
    }
    return list.filter(el => el instanceof HTMLElement && sized(el));
};
const byPoint = (x, y) => {
    const found = document.elementFromPoint(x, y);
    return found ? [found] : [];
};
const matchAll = target => {
    if (typeof target.ref === 'string') return [byRef(target.ref)];
    if (typeof target.role === 'string') return byRole(target.role, target.name);
    if (typeof target.selector === 'string') return bySelector(target.selector);
    if (typeof target.text === 'string') return byText(target.text);
    if (typeof target.x === 'number' && typeof target.y === 'number') return byPoint(target.x, target.y);
    throw failure('bad_target', 'target needs ref, role, selector, text or x and y');
};
const wanted = target => {
    if (typeof target.ref === 'string') return target.ref;
    if (typeof target.role === 'string') {
        return typeof target.name === 'string'
            ? `${target.role} ${JSON.stringify(target.name)}`
            : `role ${target.role}`;
    }
    if (typeof target.selector === 'string') return JSON.stringify(target.selector);
    if (typeof target.text === 'string') return JSON.stringify(target.text);
    return `${target.x},${target.y}`;
};
const resolve = async target => (target ? single(matchAll(target), wanted(target)) : null);
const reveal = el => {
    if (!onScreen(el)) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
};
const centre = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const mouse = (el, type, at, extra = {}) => {
    const init = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: at.x,
        clientY: at.y,
        button: 0,
        buttons: type.endsWith('down') ? 1 : 0,
        ...extra,
    };
    const event = type.startsWith('pointer')
        ? new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, ...init })
        : new MouseEvent(type, init);
    return el.dispatchEvent(event);
};
const click = target => {
    const picked = actionable(target);
    reveal(picked);
    const at = target === picked || picked.contains(target) ? centre(target) : centre(picked);
    const hit = document.elementFromPoint(at.x, at.y);
    if (hit && hit !== picked && !picked.contains(hit) && !hit.contains(picked)) {
        throw failure('bad_target', `the target is covered by ${JSON.stringify(describe(hit))}`);
    }
    const el = hit && picked.contains(hit) ? hit : picked;
    mouse(el, 'pointerover', at);
    mouse(el, 'mouseover', at);
    const down = mouse(el, 'pointerdown', at);
    if (down) mouse(el, 'mousedown', at);
    if (typeof picked.focus === 'function' && picked.matches(INTERACTIVE)) picked.focus({ preventScroll: true });
    mouse(el, 'pointerup', at);
    if (down) mouse(el, 'mouseup', at);
    mouse(el, 'click', at, { detail: 1 });
    return { clicked: describe(picked), at: { x: Math.round(at.x), y: Math.round(at.y) } };
};
const editable = (el, descend) => {
    if (!el) return null;
    if (el.tagName === 'TEXTAREA' || el.isContentEditable) return el;
    if (
        el.tagName === 'INPUT' &&
        !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(el.type)
    ) {
        return el;
    }
    if (!descend) return null;
    const inner = el.querySelector('textarea, input, [contenteditable=""], [contenteditable="true"]');
    return inner && sized(inner) ? editable(inner, false) : null;
};
const valueSetter = el => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    return Object.getOwnPropertyDescriptor(proto, 'value').set;
};
const currentText = el => (el.isContentEditable ? el.innerText : el.value);
const isEmpty = el =>
    el.isContentEditable ? /^\n?$/.test(el.innerText) : el.value === '' && !(el.validity && el.validity.badInput);
const lastText = el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) last = node;
    return last;
};
const caret = (el, clear) => {
    const range = document.createRange();
    if (clear) {
        range.selectNodeContents(el);
    } else {
        const tail = lastText(el);
        if (tail) range.setStart(tail, tail.length);
        else range.selectNodeContents(el);
        range.collapse(Boolean(tail));
    }
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
};
const insert = async (el, text, clear) => {
    el.focus({ preventScroll: true });
    if (el.isContentEditable) {
        caret(el, clear);
    } else if (clear) {
        el.select();
    } else {
        try {
            const end = el.value.length;
            el.setSelectionRange(end, end);
        } catch {
            el.focus({ preventScroll: true });
        }
    }
    const before = currentText(el);
    if (!text && isEmpty(el)) return;
    const handled = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
    await later(0);
    const restored = !text && el.isContentEditable && !isEmpty(el);
    if (!restored && (handled || currentText(el) !== before)) return;
    if (restored) caret(el, true);
    const inputType = text ? 'insertText' : 'deleteContentBackward';
    const data = text || null;
    const proceed = el.dispatchEvent(
        new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data })
    );
    if (!proceed) return;
    if (el.isContentEditable) {
        const selection = getSelection();
        const range = selection.getRangeAt(0);
        range.deleteContents();
        if (text) range.insertNode(document.createTextNode(text));
        range.collapse(false);
    } else {
        valueSetter(el).call(el, clear ? text : el.value + text);
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
    if (!el.isContentEditable) el.dispatchEvent(new Event('change', { bubbles: true }));
};
const type = async (target, text, clear) => {
    const el = target ? editable(target, true) : editable(document.activeElement, false);
    if (!el) {
        throw failure('not_editable', target ? 'the target is not a text field' : 'no text field is focused');
    }
    if (el.disabled || el.readOnly) throw failure('not_editable', 'the text field is disabled or read only');
    reveal(el);
    await insert(el, text, clear);
    await later(30);
    return { typed: text.length, field: describe(el), value: clip(currentText(el)) };
};
const KEYS = {
    Enter: ['Enter', 13],
    Escape: ['Escape', 27],
    Tab: ['Tab', 9],
    Backspace: ['Backspace', 8],
    Delete: ['Delete', 46],
    ArrowUp: ['ArrowUp', 38],
    ArrowDown: ['ArrowDown', 40],
    ArrowLeft: ['ArrowLeft', 37],
    ArrowRight: ['ArrowRight', 39],
    Home: ['Home', 36],
    End: ['End', 35],
    PageUp: ['PageUp', 33],
    PageDown: ['PageDown', 34],
    ' ': ['Space', 32],
};
const codeOf = key => {
    if (KEYS[key]) return KEYS[key];
    if (/^[a-z]$/i.test(key)) return [`Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0)];
    if (/^[0-9]$/.test(key)) return [`Digit${key}`, key.charCodeAt(0)];
    return ['', key.charCodeAt(0)];
};
const press = (target, key, modifiers) => {
    const el = target || document.activeElement || document.body;
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
    const [code, keyCode] = codeOf(key);
    const init = {
        key,
        code,
        keyCode,
        which: keyCode,
        bubbles: true,
        cancelable: true,
        composed: true,
        shiftKey: modifiers.includes('shift'),
        ctrlKey: modifiers.includes('ctrl'),
        altKey: modifiers.includes('alt'),
        metaKey: modifiers.includes('meta'),
    };
    const kept = el.dispatchEvent(new KeyboardEvent('keydown', init));
    if (kept && key.length === 1 && !init.ctrlKey && !init.metaKey) {
        el.dispatchEvent(new KeyboardEvent('keypress', init));
    }
    let submitted = false;
    if (kept && key === 'Enter' && el.tagName === 'INPUT' && el.form && !modifiers.length) {
        el.form.requestSubmit();
        submitted = true;
    }
    el.dispatchEvent(new KeyboardEvent('keyup', init));
    return { key, target: describe(el), prevented: !kept, submitted };
};
const scrollable = el => {
    const style = getComputedStyle(el);
    const y = /(auto|scroll|overlay)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const x = /(auto|scroll|overlay)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1;
    return y || x;
};
const root = () => document.scrollingElement || document.documentElement;
const rootScrolls = () => root().scrollHeight > innerHeight + 1 || root().scrollWidth > innerWidth + 1;
const scrollers = () => {
    const found = [];
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
        if (node instanceof HTMLElement && visible(node) && scrollable(node)) found.push(node);
    }
    return found;
};
const containerOf = target => {
    if (target) {
        for (let el = target; el && el !== document.body; el = el.parentElement) {
            if (scrollable(el)) return el;
        }
        return root();
    }
    if (rootScrolls()) return root();
    const area = el => {
        const r = el.getBoundingClientRect();
        return r.width * r.height;
    };
    return scrollers().sort((a, b) => area(b) - area(a))[0] || root();
};
const reversedOf = el => {
    const style = getComputedStyle(el);
    const flex = style.display.includes('flex');
    return {
        x: (flex && style.flexDirection === 'row-reverse') || el.scrollLeft < 0,
        y: (flex && style.flexDirection === 'column-reverse') || el.scrollTop < 0,
    };
};
const position = el => {
    const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
    const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
    const reversed = reversedOf(el);
    const out = {
        x: Math.round(reversed.x ? el.scrollLeft + maxX : el.scrollLeft),
        y: Math.round(reversed.y ? el.scrollTop + maxY : el.scrollTop),
        maxX,
        maxY,
    };
    if (reversed.x || reversed.y) out.reversed = true;
    return out;
};
const rawOf = (el, goal) => {
    const reversed = reversedOf(el);
    const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
    const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
    return { left: reversed.x ? goal.x - maxX : goal.x, top: reversed.y ? goal.y - maxY : goal.y };
};
const whereOf = el => (el === root() ? { page: true } : describe(el));
const scroll = async (target, by, to) => {
    const el = containerOf(target);
    const before = position(el);
    const isRoot = el === root();
    const goal = {
        x: to ? (to.x === 'end' ? before.maxX : typeof to.x === 'number' ? to.x : before.x) : before.x + (by.x || 0),
        y: to ? (to.y === 'end' ? before.maxY : typeof to.y === 'number' ? to.y : before.y) : before.y + (by.y || 0),
    };
    const at = isRoot ? { x: innerWidth / 2, y: innerHeight / 2 } : centre(el);
    const hit = document.elementFromPoint(at.x, at.y);
    const wheelTarget = hit && el.contains(hit) ? hit : el;
    const wheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: at.x,
        clientY: at.y,
        deltaX: goal.x - before.x,
        deltaY: goal.y - before.y,
        deltaMode: 0,
    });
    if (wheelTarget.dispatchEvent(wheel)) el.scrollTo({ ...rawOf(el, goal), behavior: 'instant' });
    await later(60);
    return { container: whereOf(el), before, after: position(el) };
};
const QUERY_MAX = 500;
const query = (target, limit) => {
    const scope = target || document.body || document.documentElement;
    const cap = Math.min(Math.max(limit || 200, 1), QUERY_MAX);
    const picked = [];
    let more = false;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
        if (!(node instanceof HTMLElement) || !visible(node)) continue;
        const marked =
            node.matches(INTERACTIVE) ||
            /^H[1-6]$/.test(node.tagName) ||
            node.hasAttribute('role') ||
            node.hasAttribute('aria-label') ||
            (getComputedStyle(node).cursor === 'pointer' &&
                !(node.parentElement && getComputedStyle(node.parentElement).cursor === 'pointer'));
        if (!marked) continue;
        if (picked.length >= cap) {
            more = true;
            break;
        }
        picked.push(describe(node));
    }
    return {
        ready: document.readyState,
        url: location.pathname + location.search + location.hash,
        title: document.title,
        viewport: { width: innerWidth, height: innerHeight },
        scroll: position(root()),
        scrollers: scrollers()
            .slice(0, 20)
            .map(el => ({ ...describe(el), scroll: position(el) })),
        target: target ? describe(target) : undefined,
        elements: picked,
        truncated: more,
    };
};
const READ_STATES = ['checked', 'expanded', 'selected'];
const measure = (list, asserts) => {
    const actual = { count: list.length };
    const keys = Object.keys(asserts);
    const ok = { count: asserts.count === undefined || asserts.count === list.length };
    if (keys.every(key => key === 'count')) return { ok: ok.count, actual };
    if (!list.length) {
        throw failure('not_found', 'no visible element matches the target; assert count 0 to check that it is gone');
    }
    if (list.length > 1) return { many: list };
    const el = list[0];
    const state = stateOf(el);
    actual.visible = sized(el) && onScreen(el);
    actual.enabled = !state.disabled;
    for (const key of READ_STATES) {
        if (state[key] !== undefined) actual[key] = state[key];
    }
    if (state.value !== undefined) actual.value = state.value;
    actual.text = textOf(el);
    const flat = String(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? fieldValue(el) : shownText(el))
        .replace(/\s+/g, ' ')
        .trim();
    const pass = {
        visible: () => actual.visible === asserts.visible,
        enabled: () => actual.enabled === asserts.enabled,
        checked: () => actual.checked === asserts.checked,
        expanded: () => actual.expanded === asserts.expanded,
        selected: () => actual.selected === asserts.selected,
        value: () => !secret(el) && isField(el) && el.value === asserts.value,
        text: () => flat.includes(asserts.text.replace(/\s+/g, ' ').trim()),
        count: () => ok.count,
    };
    return { ok: keys.every(key => pass[key]()), actual, element: describe(el) };
};
const expect = (target, asserts) => {
    const outcome = measure(matchAll(target), asserts);
    if (outcome.many) single(outcome.many, wanted(target));
    return outcome;
};
const navigate = path => {
    let url;
    try {
        url = new URL(path, location.origin);
    } catch {
        throw failure('bad_params', 'path is not a URL path');
    }
    if (url.origin !== location.origin) throw failure('bad_params', "path must stay on this page's origin");
    const current = history.state;
    const state =
        current && typeof current.idx === 'number'
            ? { usr: null, key: Math.random().toString(36).slice(2, 10), idx: current.idx + 1 }
            : null;
    history.pushState(state, '', url.pathname + url.search + url.hash);
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
    return { path: location.pathname + location.search };
};
const run = async () => {
    if (Date.now() > DEADLINE) {
        throw failure('page_timeout', 'the call arrived after its deadline, so nothing was done');
    }
    if (METHOD === 'page.navigate') return navigate(PARAMS.path);
    if (METHOD === 'page.location') return { path: location.pathname + location.search };
    if (METHOD === 'page.expect') return expect(PARAMS.target, PARAMS.expect);
    const target = await resolve(PARAMS.target);
    switch (METHOD) {
        case 'page.click':
            if (!target) throw failure('bad_target', 'page.click needs a target');
            return click(target);
        case 'page.type':
            return type(target, PARAMS.text, PARAMS.clear === true);
        case 'page.key':
            return press(target, PARAMS.key, PARAMS.modifiers || []);
        case 'page.scroll':
            return scroll(target, PARAMS.by || {}, PARAMS.to || null);
        case 'page.query':
            return query(target, PARAMS.limit);
        default:
            throw failure('bad_params', `unknown page method ${METHOD}`);
    }
};
run().then(
    result => answer({ ok: true, result }),
    error =>
        answer({
            ok: false,
            code: error.code || 'page_failed',
            message: String(error.message || error),
            ...(error.candidates ? { candidates: error.candidates } : {}),
        })
);
