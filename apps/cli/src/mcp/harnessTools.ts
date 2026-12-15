import { AgentToolError, READ_ONLY } from '@chatic/agent-tools';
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

export const HARNESS_READ_TOOLS = ['screenshot', 'logs_tail', 'mini_app_list', 'studio_get', 'studio_events'] as const;

export const HARNESS_WRITE_TOOLS = [
    'app_reload',
    'app_source',
    'mini_app_open',
    'mini_app_close',
    'studio_set',
    'studio_push',
] as const;

const LOG_FILES = ['webview', 'node', 'shell'];
const SHOT_SCOPES = ['window', 'page'];
const DEFAULT_LOG_LINES = 100;
const MAX_LOG_LINES = 1000;

const MAX_STUDIO_WAIT_MS = 25_000;
const PUSH_FIELDS = ['body', 'roomId', 'cid', 'sid'] as const;

const STUDIO_PERMS =
    "The person's Studio permission table decides what is allowed: screen, net, notify (and studio_push), logs, events and shot start allowed; theme, app, checkout, env and chat start off. The table also covers screenshot (shot), logs_tail (logs) and app_source with set (env). A refused call is the tool error not_allowed naming the area; only the person can allow it.";

const STUDIO_KEYS = [
    'Keys: screen.view (device|web), screen.device (a preset id: iphone-15, iphone-15-pro-max, iphone-se, iphone-duo, galaxy-s23, pixel-7, tablet, ipad-mini; or {width, height} 240-3840), screen.webWidth (240-3840), screen.webHeight (240-3840), screen.webSize ({width, height}, each 240-3840), screen.zoom (50-200), screen.safeArea (boolean);',
    'net.offline (boolean), net.latencyMs (0-30000) for the web page only;',
    'notify.mode (auto|inapp|os|off);',
    'checkout.mode (none|web), checkout.sandbox (boolean);',
    'theme.preset (none|light|dark|a saved name), theme.token.<--name> (a CSS value, null removes), theme.tokens ({"--name": value} or null), theme.reset (any value, clears the preset and tokens), theme.save (a name), theme.remove (a saved name); every key needs a value, so an action key like theme.reset takes any value;',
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

export const harnessTools = (call: ShellCall, getSettings: () => Settings): ToolDef[] => {
    const allow = (needsWrite: boolean): void => {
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
    const forward =
        (method: string, needsWrite: boolean) =>
        async (params: unknown): Promise<unknown> => {
            allow(needsWrite);
            return call(method, asParams(params));
        };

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
            name: 'studio_get',
            annotations: READ_ONLY,
            description: `Read the DoU Studio state: { state (screen, net, notify, checkout, theme, perms), panel (expanded or not), app (the app settings), source, devices, sandboxAllowed, cursor, keys }. The Studio changes the environment the DoU web runs in. ${STUDIO_PERMS}`,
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
            name: 'studio_push',
            annotations: LOCAL_UI,
            description: `Show a test push in DoU Studio, like the virtual shell's push.tap: the same delivery as a real push, routed by notify.mode; a tap opens roomId in cloud cid and site sid. Answers { delivered }. Ids hold letters, digits and - _ . : only. ${STUDIO_PERMS}`,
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
