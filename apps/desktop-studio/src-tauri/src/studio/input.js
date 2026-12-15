const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
if (!invoke) return;
const answer = reply => invoke('page_reply', { id: ID, reply }).catch(() => undefined);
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
const labelOf = el =>
    clip(
        el.getAttribute('aria-label') ||
            el.getAttribute('placeholder') ||
            el.getAttribute('title') ||
            el.getAttribute('alt') ||
            ''
    );
const textOf = el =>
    clip(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? el.value : el.innerText || el.textContent);
const hintOf = el => {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const test = el.getAttribute('data-testid');
    if (test) return `[data-testid="${CSS.escape(test)}"]`;
    return undefined;
};
const describe = el => {
    const out = { role: roleOf(el), tag: el.tagName.toLowerCase(), text: textOf(el), rect: boxOf(el) };
    const label = labelOf(el);
    if (label) out.label = label;
    const hint = hintOf(el);
    if (hint) out.selector = hint;
    if (el === document.activeElement) out.focused = true;
    if (el.disabled === true || el.getAttribute('aria-disabled') === 'true') out.disabled = true;
    return out;
};
const ownText = el => {
    const words = [labelOf(el)];
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') words.push(clip(el.value));
    else words.push(clip(el.innerText || el.textContent));
    return words;
};
const byText = wanted => {
    const needle = clip(wanted);
    if (!needle) throw failure('bad_target', 'target text is empty');
    const exact = [];
    const partial = [];
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
        if (!(node instanceof HTMLElement) || !sized(node)) continue;
        const words = ownText(node);
        if (words.includes(needle)) exact.push(node);
        else if (words.some(word => word.includes(needle))) partial.push(node);
    }
    const deepest = list => list.filter(el => !list.some(other => other !== el && el.contains(other)));
    const pick = list => {
        const leaves = deepest(list);
        return leaves.find(onScreen) || leaves[0];
    };
    const found = pick(exact) || pick(partial);
    if (!found) throw failure('not_found', `no visible element shows ${JSON.stringify(needle)}`);
    return found;
};
const bySelector = selector => {
    let list;
    try {
        list = Array.from(document.querySelectorAll(selector));
    } catch (error) {
        throw failure('bad_target', `not a CSS selector: ${error.message}`);
    }
    const found = list.find(visible) || list.find(sized);
    if (!found) throw failure('not_found', `nothing visible matches ${JSON.stringify(selector)}`);
    return found;
};
const byPoint = (x, y) => {
    const found = document.elementFromPoint(x, y);
    if (!found) throw failure('not_found', `nothing is at ${x},${y}`);
    return found;
};
const resolve = target => {
    if (!target) return null;
    if (typeof target.selector === 'string') return bySelector(target.selector);
    if (typeof target.text === 'string') return byText(target.text);
    if (typeof target.x === 'number' && typeof target.y === 'number') return byPoint(target.x, target.y);
    throw failure('bad_target', 'target needs selector, text or x and y');
};
const actionable = el => el.closest(INTERACTIVE) || el;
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
    const handled = document.execCommand('insertText', false, text);
    await later(0);
    if (handled || currentText(el) !== before) return;
    const proceed = el.dispatchEvent(
        new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text })
    );
    if (!proceed) return;
    if (el.isContentEditable) {
        const selection = getSelection();
        const range = selection.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(text));
        range.collapse(false);
    } else {
        valueSetter(el).call(el, clear ? text : el.value + text);
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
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
const run = async () => {
    if (Date.now() > DEADLINE) {
        throw failure('page_timeout', 'the call arrived after its deadline, so nothing was done');
    }
    const target = resolve(PARAMS.target);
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
    error => answer({ ok: false, code: error.code || 'page_failed', message: String(error.message || error) })
);
