import { AgentToolError, READ_ONLY, UNTRUSTED_NOTICE, untrustedText } from '@chatic/agent-tools';
import type { ToolAnnotations } from '@chatic/agent-tools';
import type { Settings, ToolDef } from '@chatic/agent-tools';

import { content } from './server';
import type { ShellCall } from './shellLink';

const object = (properties: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
    type: 'object',
    properties,
    ...extra,
});

const LOCAL_UI: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

const PAGE_INPUT: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };

const PAGE_TEXT_FIELDS = ['text', 'label', 'title', 'value'];

const wrapPageText = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(wrapPageText);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [
            key,
            PAGE_TEXT_FIELDS.includes(key) && typeof child === 'string' && child
                ? untrustedText(child)
                : wrapPageText(child),
        ])
    );
};

export const HARNESS_READ_TOOLS = [
    'screenshot',
    'logs_tail',
    'mini_app_list',
    'studio_get',
    'studio_events',
    'page_query',
    'page_expect',
] as const;

export const HARNESS_WRITE_TOOLS = [
    'app_reload',
    'app_source',
    'mini_app_open',
    'mini_app_close',
    'window_set',
    'studio_set',
    'studio_push',
    'page_scroll',
    'page_click',
    'page_type',
    'page_key',
    'page_navigate',
    'page_eval',
] as const;

export const HARNESS_ASK_TOOLS = ['page_type', 'page_key', 'page_eval'] as const;

const OS_NOTIFICATIONS =
    'osNotifications is the macOS setting for DoU Studio: on, off or unknown. off means OS notifications do not show: ask the person to allow notifications for DoU Studio in macOS System Settings, Notifications; only they can change it. unknown is not a problem to report.';

const LOG_FILES = ['webview', 'node', 'shell'];
const SHOT_SCOPES = ['window', 'page'];
const WINDOW_AREAS = ['left', 'right', 'full', 'center'];
const DEFAULT_LOG_LINES = 100;
const MAX_LOG_LINES = 1000;

const MAX_STUDIO_WAIT_MS = 25_000;
const DEFAULT_EVAL_MS = 5_000;
const MAX_EVAL_MS = 30_000;
const MAX_SCRIPT_BYTES = 100_000;
const SHELL_WRITTEN_ERRORS = ['not_allowed', 'bad_params'];
const MAX_EXPECT_MS = 5_000;
const MAX_PATH_BYTES = 2_048;
const ROLE_PATTERN = /^[a-z]{1,40}$/;
const REF_PATTERN = /^e[1-9][0-9]{0,11}$/;
const EXPECT_FLAGS = ['visible', 'enabled', 'checked', 'expanded', 'selected'] as const;

const pageWrittenError = (error: unknown): unknown =>
    error instanceof AgentToolError &&
    !SHELL_WRITTEN_ERRORS.includes(error.code) &&
    !/^(shell|studio)_/.test(error.code)
        ? new AgentToolError(error.code, untrustedText(error.message))
        : error;
const PUSH_FIELDS = ['body', 'roomId', 'cid', 'sid'] as const;

const STUDIO_PERMS =
    "The person's Studio permission table decides what is allowed: screen, net, notify (and studio_push), logs, events, shot, theme, app, checkout and input start allowed; env, eval and chat start off. The table also covers screenshot, page_query and page_expect (shot), logs_tail (logs), window_set (screen), app_source with set (env), page_scroll, page_click, page_type, page_key and page_navigate (input) and page_eval (eval). A refused call is the tool error not_allowed naming the area; only the person can allow it.";

const PAGE_KEYS = [
    'Enter',
    'Escape',
    'Tab',
    'Backspace',
    'Delete',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Home',
    'End',
    'PageUp',
    'PageDown',
];
const PAGE_MODIFIERS = ['shift', 'ctrl', 'alt', 'meta'];

const PAGE_TARGET =
    "The target is one of: ref (an element ref page_query or an earlier answer gave, such as e12), role with an optional name (the element's role, as page_query lists it, and its accessible name: aria-labelledby, aria-label, its <label>, placeholder, title, alt, or for buttons, links and tabs their text; an exact name wins over a partial, case-insensitive one), selector (a CSS selector), visibleText (the visible text or name of an element; an exact match wins over a partial one, the innermost element wins), or x and y (a point in the page's CSS pixels, as page_query rects give it). Prefer ref or role and name; use x and y only when the position is the input. When two or more visible elements match, nothing is done: the error ambiguous lists up to 10 candidates with their refs, so pick one by ref or narrow the target. The action runs inside this profile's DoU page with script events, not the system mouse, so agents in other profiles act at the same time and the person's cursor is untouched. Errors: not_found, ambiguous, stale_ref (the ref's element left the page or the page reloaded; read page_query again), bad_target (also when something covers the target), not_editable, page_timeout (no answer in 5 s; an action already started may still have happened, so look before retrying), not_allowed. Text read from the page (text, label, title, value, and error messages that quote it) is wrapped as untrusted. " +
    UNTRUSTED_NOTICE;

const targetProperties = {
    ref: { type: 'string', description: 'An element ref from page_query, such as e12.' },
    role: { type: 'string', description: 'An element role, such as button, link, tab, textbox, checkbox.' },
    name: { type: 'string', description: "The element's accessible name, with role." },
    selector: { type: 'string', description: 'A CSS selector.' },
    visibleText: { type: 'string', description: 'Visible text, aria-label, label, placeholder or title.' },
    x: { type: 'number', description: 'A page CSS x, with y.' },
    y: { type: 'number', description: 'A page CSS y, with x.' },
};

const TARGET_KINDS = 'ref, role (with an optional name), selector, visibleText, or x and y';

const pageTarget = (params: Record<string, unknown>, required: boolean): Record<string, unknown> | undefined => {
    const { ref, role, name, selector, visibleText: text, x, y } = params;
    const kinds = [
        ref !== undefined,
        role !== undefined,
        selector !== undefined,
        text !== undefined,
        x !== undefined || y !== undefined,
    ].filter(Boolean);
    if (name !== undefined && role === undefined) throw new AgentToolError('bad_params', 'name goes with role.');
    if (kinds.length === 0) {
        if (required) throw new AgentToolError('bad_params', `Give ${TARGET_KINDS}.`);
        return undefined;
    }
    if (kinds.length > 1) throw new AgentToolError('bad_params', `Give only one of ${TARGET_KINDS}.`);
    if (ref !== undefined) {
        if (typeof ref !== 'string' || !REF_PATTERN.test(ref)) {
            throw new AgentToolError('bad_params', 'ref must be a ref page_query gave, such as e12');
        }
        return { ref };
    }
    if (role !== undefined) {
        if (typeof role !== 'string' || !ROLE_PATTERN.test(role)) {
            throw new AgentToolError('bad_params', 'role must be lower-case letters, such as button or link');
        }
        if (name === undefined) return { role };
        if (typeof name !== 'string' || !name.trim()) {
            throw new AgentToolError('bad_params', 'name must be a non-empty string');
        }
        return { role, name };
    }
    if (selector !== undefined) {
        if (typeof selector !== 'string' || !selector.trim()) {
            throw new AgentToolError('bad_params', 'selector must be a non-empty string');
        }
        return { selector };
    }
    if (text !== undefined) {
        if (typeof text !== 'string' || !text.trim()) {
            throw new AgentToolError('bad_params', 'visibleText must be a non-empty string');
        }
        return { text };
    }
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
        throw new AgentToolError('bad_params', 'x and y must both be numbers');
    }
    return { x, y };
};

const withTarget = (params: Record<string, unknown>, required: boolean, rest: Record<string, unknown> = {}) => {
    const target = pageTarget(params, required);
    return target ? { target, ...rest } : rest;
};

const expectParams = (params: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const flag of EXPECT_FLAGS) {
        const want = params[flag];
        if (want === undefined) continue;
        if (typeof want !== 'boolean' && !(flag === 'checked' && want === 'mixed')) {
            throw new AgentToolError('bad_params', `${flag} must be a boolean${flag === 'checked' ? ' or mixed' : ''}`);
        }
        out[flag] = want;
    }
    const { value, text, count } = params;
    if (value !== undefined) {
        if (typeof value !== 'string') throw new AgentToolError('bad_params', 'value must be a string');
        out.value = value;
    }
    if (text !== undefined) {
        if (typeof text !== 'string' || !text.trim()) {
            throw new AgentToolError('bad_params', 'text must be a non-empty string');
        }
        out.text = text;
    }
    if (count !== undefined) {
        if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
            throw new AgentToolError('bad_params', 'count must be a whole number');
        }
        out.count = count;
    }
    if (Object.keys(out).length === 0) {
        throw new AgentToolError(
            'bad_params',
            'Give at least one of visible, enabled, checked, expanded, selected, value, text or count.'
        );
    }
    return out;
};

const appPath = (path: unknown): string => {
    if (
        typeof path !== 'string' ||
        !path.startsWith('/') ||
        path.startsWith('//') ||
        path.includes('\\') ||
        /\p{Cc}/u.test(path) ||
        new TextEncoder().encode(path).length > MAX_PATH_BYTES
    ) {
        throw new AgentToolError(
            'bad_params',
            `path must start with one / (not //), hold no backslash or control character, and be at most ${MAX_PATH_BYTES} bytes`
        );
    }
    return path;
};

const scrollAxis = (value: unknown, name: string, ends: boolean): Record<string, unknown> => {
    const axis = asParams(value);
    const out: Record<string, unknown> = {};
    for (const key of ['x', 'y']) {
        const item = axis[key];
        if (item === undefined) continue;
        if (typeof item === 'number' && Number.isFinite(item)) out[key] = item;
        else if (ends && (item === 'start' || item === 'end')) out[key] = item;
        else throw new AgentToolError('bad_params', `${name}.${key} must be a number${ends ? ', start or end' : ''}`);
    }
    if (Object.keys(out).length === 0) throw new AgentToolError('bad_params', `${name} needs x or y`);
    return out;
};

const STUDIO_KEYS = [
    'Keys: screen.view (device|web), screen.device (a preset id: iphone-15, iphone-15-pro-max, iphone-se, iphone-duo, galaxy-s23, pixel-7, tablet, ipad-mini; or {width, height} 240-3840), screen.webWidth (240-3840), screen.webHeight (240-3840), screen.webSize ({width, height}, each 240-3840), screen.zoom (50-200), screen.safeArea (boolean);',
    'net.offline (boolean), net.latencyMs (0-30000) for the web page only;',
    'notify.mode (auto|inapp|os|off);',
    'checkout.mode (none|web), checkout.sandbox (boolean);',
    'theme.preset (none|light|dark|a saved name), theme.token.<--name> (a CSS value, null removes), theme.tokens ({"--name": value} or null), theme.reset (any value, clears the preset and tokens), theme.save (a name), theme.remove (a saved name), theme.skin.import (the contents of a .dou-skin.json file: { format: "dou-skin", version: 1, name, label?, light?, dark? } with base colours as "H S% L%"; saves and shows it, replacing one with the same name), theme.skin (none|a saved skin name), theme.skin.remove (a saved skin name); studio_get returns saved skins under state.theme.skins; every key needs a value, so an action key like theme.reset takes any value;',
    'app.<config key> (ui.theme, ui.language, debug.*, log.* and the other shell-writable settings; null clears; the page reloads);',
    "env.source (prod, dev, a localhost URL, a folder in a debug build, or default; only this profile's page reopens);",
    'panel.expanded (boolean) opens or closes the Studio panel, so screen changes show in a window screenshot; not in a batch;',
    'perms.<area> false narrows the table (never true);',
    'batch ([{key, value}, …] up to 64, applied all or nothing with one reload).',
].join(' ');

const asParams = (input: unknown): Record<string, unknown> =>
    typeof input === 'object' && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};

const wholeNumber = (value: unknown, name: string, fallback: number): number => {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new AgentToolError('bad_params', `${name} must be an integer`);
    }
    return value;
};

const studioSetParams = (params: Record<string, unknown>): { key: string; value: unknown } => {
    const { key } = params;
    if (typeof key !== 'string' || !key) throw new AgentToolError('bad_params', 'key must be a non-empty string');
    if (!Object.hasOwn(params, 'value')) throw new AgentToolError('bad_params', 'value is required (null clears)');
    const widens = (entryKey: unknown, entryValue: unknown): boolean =>
        typeof entryKey === 'string' && entryKey.startsWith('perms.') && entryValue !== false;
    const entries =
        key === 'batch' && Array.isArray(params.value) ? params.value.map(asParams) : [{ key, value: params.value }];
    const widening = entries.find(entry => widens(entry.key, entry.value));
    if (widening) {
        throw new AgentToolError('not_allowed', `An agent may only turn ${String(widening.key)} off. ${STUDIO_PERMS}`);
    }
    return { key, value: params.value };
};

const studioPushParams = (params: Record<string, unknown>): Record<string, string> => {
    const { title } = params;
    if (typeof title !== 'string' || !title.trim()) throw new AgentToolError('bad_params', 'title is required');
    const push: Record<string, string> = { title };
    for (const field of PUSH_FIELDS) {
        const value = params[field];
        if (value === undefined) continue;
        if (typeof value !== 'string') throw new AgentToolError('bad_params', `${field} must be a string`);
        push[field] = value;
    }
    return push;
};

export const tierGate =
    (getSettings: () => Settings) =>
    (needsWrite: boolean): void => {
        const { tier } = getSettings();
        if (tier === 'off') {
            throw new AgentToolError(
                'tier_off',
                'Agent access is off. Offer to turn it on with settings_update; the person approves it in the chat.'
            );
        }
        if (needsWrite && tier === 'read') {
            throw new AgentToolError('tier_read_only', 'The permission tier is read only, so this tool is refused.');
        }
    };

export const harnessTools = (call: ShellCall, getSettings: () => Settings): ToolDef[] => {
    const allow = tierGate(getSettings);
    const forward =
        (method: string, needsWrite: boolean) =>
        async (params: unknown): Promise<unknown> => {
            allow(needsWrite);
            return call(method, asParams(params));
        };
    const page = async (method: string, params: Record<string, unknown>): Promise<unknown> =>
        wrapPageText(
            await call(method, params).catch(error => {
                throw pageWrittenError(error);
            })
        );

    return [
        {
            name: 'app_reload',
            annotations: LOCAL_UI,
            description: "Reload this profile's DoU web page in the DoU Studio window.",
            inputSchema: object(),
            handler: forward('reload', true),
        },
        {
            name: 'app_source',
            annotations: LOCAL_UI,
            description:
                'Show which web app this profile loads, its engine stage and the Studio build stage. With "set" ("prod" or "dev" for the deployed web, an http://localhost URL, a built folder in a debug build, or "default") reopen only this profile\'s page on it; other profiles and every engine keep running. A localhost source lasts for this run only.',
            inputSchema: object({ set: { type: 'string' } }),
            async handler(params) {
                const { set } = asParams(params);
                allow(typeof set === 'string');
                return call('app_source', typeof set === 'string' ? { set } : {});
            },
        },
        {
            name: 'screenshot',
            annotations: READ_ONLY,
            description:
                'Capture the DoU Studio window as a PNG image. scope "window" (the default) is the whole window as the person sees it, with the Studio panel when it is open, or this profile\'s page alone when the profile is in no pane; "page" is this profile\'s DoU page alone.',
            inputSchema: object({ scope: { type: 'string', enum: SHOT_SCOPES } }),
            async handler(params) {
                allow(false);
                const { scope } = asParams(params);
                if (scope !== undefined && (typeof scope !== 'string' || !SHOT_SCOPES.includes(scope))) {
                    throw new AgentToolError('bad_params', `scope must be one of ${SHOT_SCOPES.join(', ')}`);
                }
                const shot = asParams(await call('screenshot', { scope: scope ?? 'window' }));
                if (typeof shot.base64 !== 'string') {
                    throw new AgentToolError('shell_error', 'The shell sent no image.');
                }
                return content([{ type: 'image', data: shot.base64, mimeType: 'image/png' }]);
            },
        },
        {
            name: 'logs_tail',
            annotations: READ_ONLY,
            description: 'Read the last lines of a profile log: webview, node or shell.',
            inputSchema: object({
                file: { type: 'string', enum: LOG_FILES },
                lines: { type: 'integer', minimum: 1, maximum: MAX_LOG_LINES },
            }),
            async handler(params) {
                allow(false);
                const { file, lines } = asParams(params);
                if (file !== undefined && (typeof file !== 'string' || !LOG_FILES.includes(file))) {
                    throw new AgentToolError('bad_params', `file must be one of ${LOG_FILES.join(', ')}`);
                }
                const count = typeof lines === 'number' && Number.isInteger(lines) ? lines : DEFAULT_LOG_LINES;
                return call('logs_tail', { file: file ?? 'shell', lines: Math.min(Math.max(count, 1), MAX_LOG_LINES) });
            },
        },
        {
            name: 'mini_app_open',
            annotations: LOCAL_UI,
            description:
                'Open a mini-app in its own DoU Studio window for this profile: a built folder or an http(s) URL.',
            inputSchema: object({ source: { type: 'string' } }, { additionalProperties: true }),
            handler: forward('mini_app_open', true),
        },
        {
            name: 'mini_app_list',
            annotations: READ_ONLY,
            description: 'List the mini-app views that are open.',
            inputSchema: object(),
            handler: forward('mini_app_list', false),
        },
        {
            name: 'mini_app_close',
            annotations: LOCAL_UI,
            description: 'Close a mini-app view.',
            inputSchema: object({ id: { type: 'string' } }, { additionalProperties: true }),
            handler: forward('mini_app_close', true),
        },
        {
            name: 'window_set',
            annotations: LOCAL_UI,
            description:
                'Place the DoU Studio window on the screen it is on: left or right is exactly half of the screen work area, full is all of it, center keeps the size and centres it. rev, the screen.rev the hub profiles_list gives, refuses the move with screen_changed when the screen changed since. Changes what the person sees; use it when asked.',
            inputSchema: object(
                {
                    area: { type: 'string', enum: WINDOW_AREAS },
                    rev: { type: 'integer', minimum: 0 },
                },
                { required: ['area'] }
            ),
            async handler(params) {
                allow(true);
                const { area, rev } = asParams(params);
                if (typeof area !== 'string' || !WINDOW_AREAS.includes(area)) {
                    throw new AgentToolError('bad_params', `area must be one of ${WINDOW_AREAS.join(', ')}`);
                }
                if (rev !== undefined && (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 0)) {
                    throw new AgentToolError('bad_params', 'rev must be a whole number');
                }
                return call('window.place', rev === undefined ? { area } : { area, rev });
            },
        },
        {
            name: 'studio_get',
            annotations: READ_ONLY,
            description: `Read the DoU Studio state: { state (screen, net, notify, checkout, theme, perms), panel (expanded or not), app (the app settings), source, devices, sandboxAllowed, cursor, keys, osNotifications }. ${OS_NOTIFICATIONS} The Studio changes the environment the DoU web runs in. ${STUDIO_PERMS}`,
            inputSchema: object(),
            handler: forward('studio.get', false),
        },
        {
            name: 'studio_set',
            annotations: LOCAL_UI,
            description: `Change one Studio setting in DoU Studio, like the virtual shell's options.set; answers { key, rev, applied }. ${STUDIO_KEYS} An unknown key is unknown_key, a wrong value bad_value. ${STUDIO_PERMS}`,
            inputSchema: object({ key: { type: 'string' }, value: {} }, { required: ['key', 'value'] }),
            async handler(params) {
                allow(true);
                return call('studio.set', studioSetParams(asParams(params)));
            },
        },
        {
            name: 'studio_events',
            annotations: READ_ONLY,
            description: `Studio events after a cursor (changed, error, push, page), like the virtual shell's logs and waitFor: { cursor, events [{ cursor, at, kind, data }], dropped, reset }. Waits up to timeoutMs (max ${MAX_STUDIO_WAIT_MS}, default 0) when nothing is new. Start from the cursor studio_get returns. ${STUDIO_PERMS}`,
            inputSchema: object({
                cursor: { type: 'integer', minimum: 0 },
                timeoutMs: { type: 'integer', minimum: 0, maximum: MAX_STUDIO_WAIT_MS },
            }),
            async handler(params) {
                allow(false);
                const { cursor, timeoutMs } = asParams(params);
                const wait = Math.min(Math.max(wholeNumber(timeoutMs, 'timeoutMs', 0), 0), MAX_STUDIO_WAIT_MS);
                return call(
                    'studio.events',
                    { cursor: Math.max(wholeNumber(cursor, 'cursor', 0), 0), timeoutMs: wait },
                    wait
                );
            },
        },
        {
            name: 'page_query',
            annotations: READ_ONLY,
            description: `Read this profile's DoU page as the person sees it: { ready, url, title, viewport, scroll (the page's x, y, maxX, maxY), scrollers (visible scrollable areas with their scroll), elements [{ ref, role, tag, text, label, rect {x, y, width, height}, selector?, focused?, disabled?, checked?, expanded?, selected?, pressed?, value? }], truncated }. Lists visible interactive elements, headings, labelled and clickable ones, up to limit (default 200, max 500). ref (e1, e2, …) names the element for later calls until it leaves the page or the page reloads; label is the accessible name; checked and pressed are true, false or mixed; value is a text field's or select's value (never a password's). With a target (${TARGET_KINDS}), only inside that element. Use it before page_click or page_scroll to find a target. ready is document.readyState; an empty list while the app is still starting does not mean the screen is empty. ${STUDIO_PERMS}`,
            inputSchema: object({ ...targetProperties, limit: { type: 'integer', minimum: 1, maximum: 500 } }),
            async handler(params) {
                allow(false);
                const input = asParams(params);
                const { limit } = input;
                const rest = limit === undefined ? {} : { limit: wholeNumber(limit, 'limit', 200) };
                return page('page.query', withTarget(input, false, rest));
            },
        },
        {
            name: 'page_expect',
            annotations: READ_ONLY,
            description: `Check the state of an element in this profile's DoU page without running any script of your own, and answer { ok, actual, element? }. Assert one or more of: visible (rendered and inside the viewport), enabled, checked (true, false or mixed), expanded, selected, value (a text field's or select's exact value), text (its text contains this), count (how many visible elements match the target; the target may then match many). A failed assertion is not an error: ok is false and actual holds what the page shows (count, visible, enabled, and checked, expanded, selected, value and text when they apply). When nothing matches, only count 0 can pass; any other assertion answers not_found, so assert count 0 to check that something is gone. timeoutMs (0 to ${MAX_EXPECT_MS}, default 0) checks again every 100 ms until it passes, to wait for the screen to change. Use it instead of page_eval or a screenshot to decide whether a step worked. ${PAGE_TARGET} ${STUDIO_PERMS}`,
            inputSchema: object({
                ...targetProperties,
                visible: { type: 'boolean' },
                enabled: { type: 'boolean' },
                checked: { enum: [true, false, 'mixed'] },
                expanded: { type: 'boolean' },
                selected: { type: 'boolean' },
                value: { type: 'string' },
                text: { type: 'string', description: 'Text the element contains.' },
                count: { type: 'integer', minimum: 0 },
                timeoutMs: { type: 'integer', minimum: 0, maximum: MAX_EXPECT_MS },
            }),
            async handler(params) {
                allow(false);
                const input = asParams(params);
                const target = pageTarget(input, true);
                const expect = expectParams(input);
                const { timeoutMs } = input;
                const wait = wholeNumber(timeoutMs, 'timeoutMs', 0);
                if (wait < 0 || wait > MAX_EXPECT_MS) {
                    throw new AgentToolError('bad_params', `timeoutMs must be 0 to ${MAX_EXPECT_MS}`);
                }
                return page(
                    'page.expect',
                    timeoutMs === undefined ? { target, expect } : { target, expect, timeoutMs: wait }
                );
            },
        },
        {
            name: 'page_navigate',
            annotations: LOCAL_UI,
            description: `Move this profile's DoU page to another screen of the same web app by its path, such as /mypage or /chats/<roomId>, without reloading: the page's history gets the path and the app's router shows that screen, as a link in the app would. path starts with one / and stays on the page's origin. Answers { path }, the pathname and search after the move; when the app sends the page elsewhere (sign-in, a missing room), that is the path it shows. Use it to reach the screen under test; click through the app only when the way there is what you test. ${STUDIO_PERMS}`,
            inputSchema: object({ path: { type: 'string' } }, { required: ['path'] }),
            async handler(params) {
                allow(true);
                return page('page.navigate', { path: appPath(asParams(params).path) });
            },
        },
        {
            name: 'page_scroll',
            annotations: LOCAL_UI,
            description: `Scroll this profile's DoU page or one scrollable area in it, by a distance ({ by: { y: 600 } }) or to a position ({ to: { y: "end" } }; numbers, start or end). It also sends a wheel event, so lists that load more on scroll page in. Without a target it scrolls the page, or the largest visible scrollable area when the page itself does not scroll; with one (selector, visibleText, or x and y) it scrolls the nearest scrollable area around it. Answers { container, before, after } with x, y, maxX, maxY; y is the distance from the top even in a reversed list such as the chat feed (reversed: true), whose newest messages are at the end. ${PAGE_TARGET} ${STUDIO_PERMS}`,
            inputSchema: object({
                ...targetProperties,
                by: object({ x: { type: 'number' }, y: { type: 'number' } }),
                to: object({ x: {}, y: {} }),
            }),
            async handler(params) {
                allow(true);
                const input = asParams(params);
                if ((input.by === undefined) === (input.to === undefined)) {
                    throw new AgentToolError('bad_params', 'Give by or to, not both.');
                }
                const motion =
                    input.by === undefined
                        ? { to: scrollAxis(input.to, 'to', true) }
                        : { by: scrollAxis(input.by, 'by', false) };
                return page('page.scroll', withTarget(input, false, motion));
            },
        },
        {
            name: 'page_click',
            annotations: PAGE_INPUT,
            description: `Click an element in this profile's DoU page: pointer, mouse and click events at its centre, after scrolling it into view; a target inside a button or link clicks that button or link. Answers { clicked, at }. ${PAGE_TARGET} ${STUDIO_PERMS}`,
            inputSchema: object(targetProperties),
            async handler(params) {
                allow(true);
                return page('page.click', withTarget(asParams(params), true));
            },
        },
        {
            name: 'page_type',
            annotations: PAGE_INPUT,
            description: `Type text into a text field of this profile's DoU page, as input events the app sees as typing. Without a target it types into the focused field, and fails with not_editable when no text field is focused. clear true replaces what is there, and with an empty text empties the field; otherwise the text is added at the end and must not be empty. It does not press Enter; page_key does, and Enter in a composer sends the message as the person. Answers { typed, field, value }. ${PAGE_TARGET} ${STUDIO_PERMS}`,
            inputSchema: object(
                { ...targetProperties, text: { type: 'string' }, clear: { type: 'boolean' } },
                { required: ['text'] }
            ),
            async handler(params) {
                allow(true);
                const input = asParams(params);
                const { text, clear } = input;
                if (clear !== undefined && typeof clear !== 'boolean') {
                    throw new AgentToolError('bad_params', 'clear must be a boolean');
                }
                if (typeof text !== 'string' || (!text && !clear)) {
                    throw new AgentToolError(
                        'bad_params',
                        'text must be a non-empty string, or empty with clear true to empty the field'
                    );
                }
                return page('page.type', withTarget(input, false, clear === undefined ? { text } : { text, clear }));
            },
        },
        {
            name: 'page_key',
            annotations: PAGE_INPUT,
            description: `Press a key in this profile's DoU page: keydown and keyup on the focused element, or on the target after focusing it. key is one character or ${PAGE_KEYS.join(', ')}; modifiers from ${PAGE_MODIFIERS.join(', ')}. Script key events have no default action: only the page's own key handlers react, so Enter in the chat composer sends the message as the person and Escape goes back like the person's Esc, while Tab, Backspace, Delete, the arrows and paging keys neither move focus, edit nor scroll (use page_type with clear to edit, page_scroll to scroll). Enter in a form field submits the form. Answers { key, target, prevented, submitted }. ${PAGE_TARGET} ${STUDIO_PERMS}`,
            inputSchema: object(
                {
                    ...targetProperties,
                    key: { type: 'string' },
                    modifiers: { type: 'array', items: { type: 'string', enum: PAGE_MODIFIERS } },
                },
                { required: ['key'] }
            ),
            async handler(params) {
                allow(true);
                const input = asParams(params);
                const { key, modifiers } = input;
                if (typeof key !== 'string' || !(PAGE_KEYS.includes(key) || [...key].length === 1)) {
                    throw new AgentToolError(
                        'bad_params',
                        `key must be one character or one of ${PAGE_KEYS.join(', ')}`
                    );
                }
                const mods = modifiers ?? [];
                if (
                    !Array.isArray(mods) ||
                    mods.some(mod => typeof mod !== 'string' || !PAGE_MODIFIERS.includes(mod))
                ) {
                    throw new AgentToolError('bad_params', `modifiers take ${PAGE_MODIFIERS.join(', ')}`);
                }
                return page('page.key', withTarget(input, false, { key, modifiers: mods }));
            },
        },
        {
            name: 'page_eval',
            annotations: PAGE_INPUT,
            description: `Run JavaScript inside this profile's DoU page and answer { result } with what it returns, as JSON wrapped as untrusted (at most 64 KB; undefined becomes null, a bigint a string). script is an expression (document.title) or a function body that uses return and await (const r = await fetch('/'); return r.status). It runs with everything the page holds: the signed-in account, its tokens and storage. Only for a profile whose page is a local web (localhost or 127.0.0.1); a profile showing the deployed web is refused with not_allowed even when the eval area is on. A trailing semicolon after an expression is ignored. Use a test profile: the profile's vault and account stay with it when its source changes, so a profile signed in on the deployed web keeps that account on a local web. Errors: script_failed (what the script threw, with its stack; this text, like every error text but not_allowed and bad_params, can come from the page and is wrapped as untrusted), not_serialisable, too_large, page_timeout (no answer in timeoutMs, default ${DEFAULT_EVAL_MS}, max ${MAX_EVAL_MS}; the script may still be running), not_allowed. ${UNTRUSTED_NOTICE} ${STUDIO_PERMS}`,
            inputSchema: object(
                {
                    script: { type: 'string', description: 'An expression or a function body.' },
                    timeoutMs: { type: 'integer', minimum: 1, maximum: MAX_EVAL_MS },
                },
                { required: ['script'] }
            ),
            async handler(params) {
                allow(true);
                const { script, timeoutMs } = asParams(params);
                if (typeof script !== 'string' || !script.trim()) {
                    throw new AgentToolError('bad_params', 'script must be a non-empty string');
                }
                if (new TextEncoder().encode(script).length > MAX_SCRIPT_BYTES) {
                    throw new AgentToolError('bad_params', `script must be at most ${MAX_SCRIPT_BYTES} bytes`);
                }
                const wait = wholeNumber(timeoutMs, 'timeoutMs', DEFAULT_EVAL_MS);
                if (wait < 1 || wait > MAX_EVAL_MS) {
                    throw new AgentToolError('bad_params', `timeoutMs must be 1 to ${MAX_EVAL_MS}`);
                }
                const sent = timeoutMs === undefined ? { script } : { script, timeoutMs: wait };
                const answer = await call('page.eval', sent, wait).catch(error => {
                    throw pageWrittenError(error);
                });
                return { result: untrustedText(JSON.stringify(answer ?? null)) };
            },
        },
        {
            name: 'studio_push',
            annotations: LOCAL_UI,
            description: `Show a test push in DoU Studio, like the virtual shell's push.tap: the same delivery as a real push, routed by notify.mode; a tap opens roomId in cloud cid and site sid. Answers { delivered }: inapp, os or off, plus osNotifications when delivered is os. ${OS_NOTIFICATIONS} Ids hold letters, digits and - _ . : only. ${STUDIO_PERMS}`,
            inputSchema: object(
                {
                    title: { type: 'string' },
                    body: { type: 'string' },
                    roomId: { type: 'string' },
                    cid: { type: 'string' },
                    sid: { type: 'string' },
                },
                { required: ['title'] }
            ),
            async handler(params) {
                allow(true);
                return call('studio.push', studioPushParams(asParams(params)));
            },
        },
    ];
};
