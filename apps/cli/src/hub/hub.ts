import { basename } from 'node:path';

import { AgentToolError, toolErrorBody } from '@chatic/agent-tools';

import { profileKey } from '../connect/claude';
import type { StopOutcome } from '../engine/control';
import { shellLink } from '../mcp/shellLink';
import { clearStopped } from '../service/agent';
import type { ShellCall } from '../mcp/shellLink';
import { waitForEngine, studioShell } from './engineStart';
import type { EngineStarter } from './engineStart';
import {
    createFolder,
    isProfileKind,
    labelOf,
    PROFILE_KINDS,
    readDefault,
    readKind,
    removeFolder,
    retireFolder,
    rootsFor,
    stageFolders,
    writeDefault,
    writeName,
} from '../profile/folders';
import type { ProfileRoots } from '../profile/folders';
import type { Stage } from '../stage/presets';
import { deleteRefusal } from '../profile/remove';
import { resolveRef } from './profiles';
import { engineAlive, openUpstream, socketExists } from './upstream';
import type { Upstream } from './upstream';

export const HUB_NAME = 'dou';
export const CHANNEL_METHOD = 'notifications/claude/channel';
export const PROFILE_PARAM = 'profile';
const DEFAULT_PROTOCOL = '2025-06-18';
const RESCAN_MS = 15_000;
const ENGINE_WAIT_MS = 20_000;
const STATUS_TIMEOUT_MS = 3_000;
const FIRST_LIST_WAIT_MS = 5_000;

export const HUB_INSTRUCTIONS_SUFFIX = [
    'This server reaches every DoU profile on this computer (each profile is its own account, device and storage).',
    'Every DoU tool takes an optional profile argument: the folder name (prod, prod-2), the profile name, or its folder path; without it the call goes to the default profile.',
    'profiles_list shows the profiles, which one is the default and which ones DoU Studio shows; profile_update changes the default.',
    'Calls to different profiles run at the same time. Channel notifications carry the profile they came from in meta.profile.',
].join(' ');

interface ToolSpec {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations?: Record<string, unknown>;
}

export const SPLIT_PRESETS = ['single', 'halves', 'stacked', 'two-one', 'thirds', 'grid'];
export const SPLIT_DIRECTIONS = ['row', 'column', 'grid'];
export const WINDOW_AREAS = ['left', 'right', 'full', 'center'];
const MAX_WEIGHT = 100;

const REV_PROPERTY = {
    type: 'integer',
    minimum: 0,
    description:
        'The screen rev from profiles_list. When the screen changed since, the call is refused with screen_changed and nothing moves; read profiles_list again. Leave it out to apply regardless.',
};

const revOf = (value: unknown): number | undefined => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
        throw new AgentToolError('bad_params', 'rev is the whole number profiles_list gives as screen.rev.');
    }
    return value;
};

const PROFILE_PROPERTY = {
    type: 'string',
    description:
        'The profile to act in: its folder name (prod, prod-2), its name, or its folder path. Default: the default profile (see profiles_list).',
};

const object = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({
    type: 'object',
    properties,
    required,
});

export const HUB_TOOLS: ToolSpec[] = [
    {
        name: 'profiles_list',
        description:
            'List the DoU profiles on this computer: folder, name, whether it is the default, whether its engine runs, the account it is signed in to, and whether DoU Studio shows it.',
        inputSchema: object({}),
        annotations: { readOnlyHint: true },
    },
    {
        name: 'profile_create',
        description:
            'Create a new profile: the next numbered folder of its stage, signed in as a new device guest. DoU Studio opens it when Studio runs. Connecting an account needs the person to approve a pairing code. A dev profile in a prod Studio (or the reverse) signs in with a phone code and gets no push.',
        inputSchema: object({
            name: { type: 'string', description: 'A name for the profile (at most 40 characters).' },
            kind: {
                type: 'string',
                enum: [...PROFILE_KINDS],
                description:
                    'What the profile is for: "dou-web" (the DoU web, the default) or "mini-app" (a mini-app under development, with the mini-app tabs in DoU Studio). It cannot be changed later.',
            },
            default: { type: 'boolean', description: 'Make it the default profile.' },
            stage: {
                type: 'string',
                enum: ['prod', 'dev'],
                description:
                    "The servers its engine talks to. Defaults to this hub's stage; the other stage needs DoU Studio running.",
            },
            source: {
                type: 'string',
                description:
                    'The web DoU Studio loads for it: "prod" or "dev" for the deployed web, or an http://localhost URL (for this run only). Needs DoU Studio running. Defaults to the deployed web of its stage.',
            },
        }),
    },
    {
        name: 'profile_update',
        description:
            'Change a profile: its name (empty removes it), whether it is the default profile, or the cloud and place its engine works in.',
        inputSchema: object(
            {
                profile: PROFILE_PROPERTY,
                name: { type: 'string' },
                default: { type: 'boolean', description: 'true makes this the default profile.' },
                cloudId: { type: 'string', description: 'Switch the engine to this cloud (see clouds_list).' },
                siteId: { type: 'string', description: 'Switch the engine to this place of the cloud.' },
            },
            ['profile']
        ),
    },
    {
        name: 'profile_delete',
        description:
            'Delete a numbered profile folder (prod-2, dev-3) and everything in it: its sign-in, storage and settings. It cannot be undone. Its engine must not be running and DoU Studio must not host it (close it first with profile_close), and neither the stage default nor the default profile can be deleted. Its Claude and Codex registrations are removed too.',
        inputSchema: object({ profile: PROFILE_PROPERTY }, ['profile']),
        annotations: { destructiveHint: true },
    },
    {
        name: 'profile_stop',
        description:
            "Stop a profile's engine: its background service when the service runs it, otherwise the engine the hub or a terminal started. The profile then stays stopped, and calls to it fail, until profile_start. An engine DoU Studio runs is refused; close the profile with profile_close instead.",
        inputSchema: object({ profile: PROFILE_PROPERTY }, ['profile']),
    },
    {
        name: 'profile_start',
        description:
            'Start the engine of a profile that profile_stop or dou stop stopped, and keep it startable again.',
        inputSchema: object({ profile: PROFILE_PROPERTY }, ['profile']),
    },
    {
        name: 'activity_list',
        description:
            'What the agent read, posted or did, newest first, per profile or across all connected profiles. Each entry carries its profile.',
        inputSchema: object({
            profile: { ...PROFILE_PROPERTY, description: 'One profile; without it, every connected profile.' },
            limit: { type: 'integer', description: '1-200, default 50.' },
        }),
        annotations: { readOnlyHint: true },
    },
    {
        name: 'profile_show',
        description:
            'Show a profile in DoU Studio: puts it in the focused pane and focuses it, opening it in Studio when needed. Changes what the person sees; use it when asked.',
        inputSchema: object({ profile: PROFILE_PROPERTY, rev: REV_PROPERTY }, ['profile']),
    },
    {
        name: 'profile_close',
        description:
            'Close a profile in DoU Studio: its DoU view and mini-app windows close, the engine Studio runs for it stops, and it stays stopped until profile_show or profile_start opens it again. The profile that started Studio, and the only profile Studio shows, are refused. Changes what the person sees; use it when asked.',
        inputSchema: object({ profile: PROFILE_PROPERTY }, ['profile']),
    },
    {
        name: 'split_set',
        description:
            'Lay out DoU Studio panes. profiles: 1 to 4 profiles in pane order (left to right, or top to bottom). preset: single, halves, stacked (top and bottom), two-one (wide left), thirds or grid (2 x 2); without profiles it fills from the tabs. weights: the share of each pane, [1,1] is exactly half each, [2,1] two thirds and one third; without profiles they apply to the panes on screen. direction: row, column or grid. A column stays at least 280 px wide, so a narrow window wraps. Changes what the person sees; use it when asked.',
        inputSchema: object({
            profiles: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 4 },
            preset: { type: 'string', enum: SPLIT_PRESETS },
            weights: {
                type: 'array',
                items: { type: 'number', exclusiveMinimum: 0, maximum: MAX_WEIGHT },
                minItems: 1,
                maxItems: 4,
            },
            direction: { type: 'string', enum: SPLIT_DIRECTIONS },
            rev: REV_PROPERTY,
        }),
    },
    {
        name: 'window_set',
        description:
            'Place the DoU Studio window on the screen it is on: left or right is exactly half of the screen work area, full is all of it, center keeps the size and centres it. Changes what the person sees; use it when asked.',
        inputSchema: object({ area: { type: 'string', enum: WINDOW_AREAS }, rev: REV_PROPERTY }, ['area']),
    },
];

const HUB_TOOL_NAMES = new Set(HUB_TOOLS.map(tool => tool.name));

export const withProfileParam = (tool: ToolSpec): ToolSpec => {
    const schema = tool.inputSchema ?? object({});
    const properties = (schema.properties as Record<string, unknown> | undefined) ?? {};
    if (PROFILE_PARAM in properties) {
        throw new Error(`The engine tool ${tool.name} already takes ${PROFILE_PARAM}; the hub cannot route it.`);
    }
    return { ...tool, inputSchema: { ...schema, properties: { ...properties, [PROFILE_PARAM]: PROFILE_PROPERTY } } };
};

export const tagNotification = (
    message: Record<string, unknown>,
    profile: string,
    label: string
): Record<string, unknown> => {
    const params = (message.params ?? {}) as Record<string, unknown>;
    const meta = (params.meta ?? {}) as Record<string, unknown>;
    const content = typeof params.content === 'string' ? `[${label} · ${profile}] ${params.content}` : params.content;
    return { ...message, params: { ...params, content, meta: { ...meta, profile } } };
};

export interface HubOptions {
    roots: ProfileRoots;
    home: string;
    version: string;
    starter: EngineStarter;
    send: (line: string) => void;
    shell?: (dir: string) => ShellCall;
    rescanMs?: number;
    remove?: (dir: string) => Promise<void>;
    served?: (dir: string) => boolean;
    stop?: (dir: string) => Promise<StopOutcome>;
    firstListWaitMs?: number;
}

type StudioEntry = { dir?: string; shown?: boolean; focused?: boolean };

interface StudioView {
    studio: string | null;
    entries: StudioEntry[];
    screen?: Record<string, unknown> | null;
}

export interface Hub {
    handle(line: string): Promise<void>;
    dispose(): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;

export const stageOf = (value: unknown, fallback: Stage): Stage => {
    if (value === undefined || value === null) return fallback;
    if (value === 'prod' || value === 'dev') return value;
    throw new AgentToolError('bad_params', 'stage is prod or dev.');
};

const toolResult = (value: unknown): unknown => ({ content: [{ type: 'text', text: JSON.stringify(value ?? null) }] });

const toolError = (error: unknown): unknown => ({
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(toolErrorBody(error)) }],
});

export const createHub = ({
    roots,
    home,
    version,
    starter,
    send,
    shell = shellLink,
    rescanMs = RESCAN_MS,
    remove = async dir => removeFolder(dir),
    served = () => false,
    stop = async () => ({ ok: false, reason: 'timeout', message: 'Stopping engines is not available here.' }),
    firstListWaitMs = FIRST_LIST_WAIT_MS,
}: HubOptions): Hub => {
    const upstreams = new Map<string, Upstream>();
    const opening = new Map<string, Promise<Upstream>>();
    let studioDirs: string[] = [];
    let refreshes = 0;
    let applied = 0;
    let engineTools: ToolSpec[] | null = null;
    let loadingTools: Promise<ToolSpec[]> | null = null;
    let listedWithoutEngine = false;
    let instructions: string | undefined;
    let timer: NodeJS.Timeout | null = null;
    let disposed = false;

    const write = (payload: Record<string, unknown>): void => {
        if (!disposed) send(JSON.stringify({ jsonrpc: '2.0', ...payload }));
    };

    const known = (): string[] => {
        const all = [home, ...stageFolders(roots), ...studioDirs];
        const seen = new Set<string>();
        return all.filter(dir => {
            const key = profileKey(dir);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    };

    const defaultDir = (): string => {
        const chosen = readDefault(home);
        if (!chosen) return home;
        return known().find(dir => profileKey(dir) === profileKey(chosen)) ?? home;
    };

    const folderOf = (dir: string): string => basename(dir);

    const onNotification = (dir: string, message: Record<string, unknown>): void => {
        if (message.method !== CHANNEL_METHOD) return;
        write(tagNotification(message, folderOf(dir), labelOf(dir, roots)));
    };

    const upstreamFor = async (dir: string, start: boolean): Promise<Upstream> => {
        const key = profileKey(dir);
        const open = upstreams.get(key);
        if (open && !open.closed) return open;
        const inFlight = opening.get(key);
        if (inFlight) return inFlight;
        const attempt = (async () => {
            if (!(await engineAlive(dir))) {
                if (!start) {
                    throw new AgentToolError('engine_stopped', `The engine of ${folderOf(dir)} is not running.`);
                }
                await starter.start(dir);
                if (!(await waitForEngine(dir, ENGINE_WAIT_MS))) {
                    throw new AgentToolError('engine_unavailable', `The engine of ${folderOf(dir)} did not start.`);
                }
            }
            const upstream = await openUpstream(dir, onNotification, { name: 'dou-hub', version });
            try {
                const init = await upstream.initialized();
                instructions ??= textOf(init.instructions);
            } catch (error) {
                upstream.close();
                throw error;
            }
            upstreams.set(key, upstream);
            return upstream;
        })();
        opening.set(key, attempt);
        try {
            return await attempt;
        } finally {
            opening.delete(key);
        }
    };

    const refreshStudio = async (): Promise<StudioView> => {
        const started = ++refreshes;
        const settle = (dirs: string[]): void => {
            if (started < applied) return;
            applied = started;
            studioDirs = dirs;
        };
        const studio = await studioShell(known());
        if (!studio) {
            settle([]);
            return { studio: null, entries: [] };
        }
        let entries: StudioEntry[] = [];
        let screen: Record<string, unknown> | null = null;
        try {
            const listed = (await shell(studio)('profiles.list')) as Record<string, unknown> & {
                profiles?: StudioEntry[];
            };
            entries = listed.profiles ?? [];
            if (typeof listed.rev === 'number') {
                screen = {
                    rev: listed.rev,
                    panes: listed.panes ?? [],
                    focused: listed.focused ?? null,
                    arrangement: listed.arrangement ?? null,
                    window: listed.window ?? null,
                };
            }
        } catch {
            entries = [];
        }
        settle(entries.map(entry => entry.dir).filter((dir): dir is string => typeof dir === 'string' && !!dir));
        return { studio, entries, screen };
    };

    const loadEngineTools = (): Promise<ToolSpec[]> => {
        if (engineTools) return Promise.resolve(engineTools);
        loadingTools ??= (async () => {
            const upstream = await upstreamFor(defaultDir(), true);
            const listed = (await upstream.request('tools/list')) as { tools?: ToolSpec[] };
            engineTools = (listed.tools ?? []).filter(tool => !HUB_TOOL_NAMES.has(tool.name)).map(withProfileParam);
            if (listedWithoutEngine) write({ method: 'notifications/tools/list_changed' });
            return engineTools;
        })().finally(() => {
            loadingTools = null;
        });
        return loadingTools;
    };

    const toolsWithin = async (waitMs: number): Promise<ToolSpec[] | null> => {
        const loading = loadEngineTools().catch(() => null);
        const timeout = new Promise<null>(resolve => {
            setTimeout(() => resolve(null), waitMs).unref?.();
        });
        return Promise.race([loading, timeout]);
    };

    const connectAll = async (): Promise<StudioView> => {
        const view = await refreshStudio().catch((): StudioView => ({ studio: null, entries: [] }));
        await Promise.all(
            known()
                .filter(socketExists)
                .map(dir => upstreamFor(dir, false).catch(() => undefined))
        );
        if (!engineTools) void loadEngineTools().catch(() => undefined);
        return view;
    };

    const resolveKnown = async (ref: string): Promise<string> => {
        try {
            return resolveRef(ref, known(), roots);
        } catch (error) {
            if (!(error instanceof AgentToolError) || error.code !== 'unknown_profile') throw error;
            await refreshStudio().catch(() => undefined);
            return resolveRef(ref, known(), roots);
        }
    };

    const target = async (args: Record<string, unknown>): Promise<string> => {
        const ref = textOf(args[PROFILE_PARAM]);
        return ref ? resolveKnown(ref) : defaultDir();
    };

    const studioCall = async (method: string, params: Record<string, unknown>, feature: string): Promise<unknown> => {
        const { studio } = await refreshStudio();
        if (!studio) {
            throw new AgentToolError('shell_unavailable', 'DoU Studio is not running, so this tool cannot run.');
        }
        try {
            return await shell(studio)(method, params);
        } catch (error) {
            if (error instanceof AgentToolError && /unknown method/i.test(error.message)) {
                throw new AgentToolError('studio_outdated', `This DoU Studio has no ${feature} yet; update it.`);
            }
            throw error;
        }
    };

    const sourceOf = async (dir: string): Promise<unknown> => {
        try {
            return await shell(dir)('app_source');
        } catch (error) {
            return { error: toolErrorBody(error).message };
        }
    };

    const status = async (dir: string): Promise<Record<string, unknown> | null> => {
        const upstream = upstreams.get(profileKey(dir));
        if (!upstream || upstream.closed) return null;
        try {
            const answer = (await upstream.request('dou/status', {}, STATUS_TIMEOUT_MS)) as Record<string, unknown>;
            return {
                signedIn: answer.signedIn === true,
                guest: answer.guest === true,
                userName: answer.userName ?? null,
                cloudName: answer.cloudName ?? null,
            };
        } catch {
            return null;
        }
    };

    const hubTools: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
        profiles_list: async () => {
            const { studio, entries, screen } = await connectAll();
            const chosen = profileKey(defaultDir());
            const profiles = await Promise.all(
                known().map(async dir => {
                    const inStudio = entries.find(entry => entry.dir && profileKey(entry.dir) === profileKey(dir));
                    const connected = upstreams.get(profileKey(dir));
                    return {
                        profile: folderOf(dir),
                        dir,
                        name: labelOf(dir, roots),
                        kind: readKind(dir),
                        default: profileKey(dir) === chosen,
                        engine: connected && !connected.closed ? 'running' : 'stopped',
                        account: await status(dir),
                        studio: inStudio
                            ? { hosted: true, shown: inStudio.shown === true, focused: inStudio.focused === true }
                            : { hosted: false },
                    };
                })
            );
            return screen ? { profiles, studio: true, screen } : { profiles, studio: studio !== null };
        },
        profile_create: async args => {
            const stage = stageOf(args.stage, roots.stage);
            if (args.source !== undefined && typeof args.source !== 'string') {
                throw new AgentToolError('bad_params', 'source must be text: prod, dev, a URL or a folder.');
            }
            const source = textOf(args.source);
            if (args.kind !== undefined && !isProfileKind(args.kind)) {
                throw new AgentToolError('bad_params', `kind must be one of ${PROFILE_KINDS.join(', ')}.`);
            }
            const kind = isProfileKind(args.kind) ? args.kind : undefined;
            const otherStage = stage !== roots.stage;
            if ((source || otherStage) && !(await refreshStudio()).studio) {
                throw new AgentToolError(
                    'shell_unavailable',
                    source
                        ? 'DoU Studio is not running, so a profile cannot be opened on a source; open Studio or leave source out.'
                        : `DoU Studio is not running, so a ${stage} profile cannot be opened from this ${roots.stage} hub; open Studio or leave stage out.`
                );
            }
            const dir = createFolder(otherStage ? rootsFor(roots.home, stage) : roots, textOf(args.name), kind);
            let via: string;
            if (source || otherStage) {
                let reply: unknown;
                try {
                    reply = await studioCall('profile_open', source ? { dir, source } : { dir }, 'opening a profile');
                } catch (error) {
                    if (error instanceof AgentToolError && error.code === 'shell_timeout') {
                        throw new AgentToolError(
                            'shell_timeout',
                            `DoU Studio did not answer in time; ${folderOf(dir)} is kept and may still open.`
                        );
                    }
                    await remove(dir).catch(() => undefined);
                    throw error;
                }
                if (source && !(reply && typeof reply === 'object' && 'source' in reply)) {
                    throw new AgentToolError(
                        'studio_outdated',
                        `This DoU Studio opened ${folderOf(dir)} on its default web; update it to open a profile on a source.`
                    );
                }
                via = 'studio';
            } else {
                via = await starter.start(dir);
            }
            if (!(await waitForEngine(dir, ENGINE_WAIT_MS))) {
                throw new AgentToolError(
                    'engine_unavailable',
                    `${folderOf(dir)} was created but its engine did not start.`
                );
            }
            const upstream = await upstreamFor(dir, false);
            let signedIn: Record<string, unknown>;
            try {
                await upstream.request('dou/session/guest', {});
                signedIn = { signedIn: true };
            } catch (error) {
                signedIn = { signedIn: false, reason: toolErrorBody(error).message };
            }
            if (args.default === true) writeDefault(home, dir);
            return {
                profile: folderOf(dir),
                dir,
                name: labelOf(dir, roots),
                kind: readKind(dir),
                stage,
                via,
                default: args.default === true,
                ...(source ? { source: await sourceOf(dir) } : {}),
                ...signedIn,
            };
        },
        profile_update: async args => {
            const dir = await target(args);
            const changed: Record<string, unknown> = {};
            if (typeof args.name === 'string') changed.name = writeName(dir, args.name);
            if (args.default === true) {
                writeDefault(home, dir);
                changed.default = true;
            }
            const cloudId = textOf(args.cloudId);
            const siteId = textOf(args.siteId);
            if (cloudId || siteId) {
                const upstream = await upstreamFor(dir, true);
                if (cloudId) changed.cloud = await upstream.request('dou/cloud/switch', { cloudId });
                if (siteId) changed.site = await upstream.request('dou/site/switch', { siteId });
            }
            if (Object.keys(changed).length === 0) {
                throw new AgentToolError('bad_params', 'Give name, default: true, cloudId or siteId.');
            }
            return { profile: folderOf(dir), ...changed };
        },
        profile_delete: async args => {
            const dir = await target(args);
            const refused = await deleteRefusal(roots, dir, {
                defaultDir: defaultDir(),
                studioHosts: async candidate => {
                    const { entries } = await refreshStudio();
                    return entries.some(entry => entry.dir && profileKey(entry.dir) === profileKey(candidate));
                },
                engineRuns: engineAlive,
                serviceServes: served,
            });
            if (refused) throw refused;
            upstreams.get(profileKey(dir))?.close();
            upstreams.delete(profileKey(dir));
            retireFolder(roots, dir);
            await remove(dir);
            return { deleted: folderOf(dir), dir };
        },
        profile_stop: async args => {
            const dir = await target(args);
            const outcome = await stop(dir);
            if (!outcome.ok) {
                throw new AgentToolError(outcome.reason === 'studio' ? 'not_allowed' : 'stop_timeout', outcome.message);
            }
            upstreams.get(profileKey(dir))?.close();
            upstreams.delete(profileKey(dir));
            starter.forget?.(dir);
            return { profile: folderOf(dir), stopped: true, service: outcome.service, engine: outcome.engine };
        },
        profile_start: async args => {
            const dir = await target(args);
            clearStopped(dir);
            starter.forget?.(dir);
            await upstreamFor(dir, true);
            return { profile: folderOf(dir), running: true };
        },
        activity_list: async args => {
            const limit = typeof args.limit === 'number' ? Math.min(Math.max(Math.floor(args.limit), 1), 200) : 50;
            const dirs = textOf(args[PROFILE_PARAM]) ? [await target(args)] : known().filter(socketExists);
            const lists = await Promise.all(
                dirs.map(async (dir): Promise<Record<string, unknown>[]> => {
                    try {
                        const upstream = await upstreamFor(dir, false);
                        const answer = (await upstream.request('dou/activity', { limit })) as {
                            entries?: Record<string, unknown>[];
                        };
                        return (answer.entries ?? []).map(entry => ({ ...entry, profile: folderOf(dir) }));
                    } catch {
                        return [];
                    }
                })
            );
            const entries = lists
                .flat()
                .sort((a, b) => Number(b.at ?? 0) - Number(a.at ?? 0))
                .slice(0, limit);
            return { entries };
        },
        profile_show: async args => {
            const dir = await target(args);
            const rev = revOf(args.rev);
            const shown = await studioCall('profiles.show', rev === undefined ? { dir } : { dir, rev }, 'split view');
            clearStopped(dir);
            starter.forget?.(dir);
            return shown;
        },
        profile_close: async args => {
            const dir = await target(args);
            const closed = (await studioCall('profiles.close', { dir }, 'profile closing')) as Record<string, unknown>;
            upstreams.get(profileKey(dir))?.close();
            upstreams.delete(profileKey(dir));
            starter.forget?.(dir);
            return { ...closed, profile: folderOf(dir), closed: true };
        },
        split_set: async args => {
            const params: Record<string, unknown> = {};
            if (args.profiles !== undefined) {
                const list = Array.isArray(args.profiles) ? args.profiles : [];
                if (list.length < 1 || list.length > 4 || list.some(ref => typeof ref !== 'string')) {
                    throw new AgentToolError('bad_params', 'profiles holds 1 to 4 profiles.');
                }
                const dirs: string[] = [];
                for (const ref of list as string[]) dirs.push(await resolveKnown(ref));
                params.dirs = dirs;
            }
            if (args.preset !== undefined) {
                if (typeof args.preset !== 'string' || !SPLIT_PRESETS.includes(args.preset)) {
                    throw new AgentToolError('bad_params', `preset is one of ${SPLIT_PRESETS.join(', ')}.`);
                }
                params.preset = args.preset;
            }
            if (args.weights !== undefined) {
                const weights = Array.isArray(args.weights) ? args.weights : [];
                const valid = (weight: unknown): boolean =>
                    typeof weight === 'number' && Number.isFinite(weight) && weight > 0 && weight <= MAX_WEIGHT;
                if (weights.length < 1 || weights.length > 4 || !weights.every(valid)) {
                    throw new AgentToolError(
                        'bad_params',
                        `weights holds 1 to 4 numbers above 0 and at most ${MAX_WEIGHT}, one per pane.`
                    );
                }
                params.weights = weights;
            }
            if (args.direction !== undefined) {
                if (typeof args.direction !== 'string' || !SPLIT_DIRECTIONS.includes(args.direction)) {
                    throw new AgentToolError('bad_params', `direction is one of ${SPLIT_DIRECTIONS.join(', ')}.`);
                }
                params.direction = args.direction;
            }
            if (params.preset !== undefined && (params.weights !== undefined || params.direction !== undefined)) {
                throw new AgentToolError('bad_params', 'preset sets the direction and weights; pass one or the other.');
            }
            if (Object.keys(params).length === 0) {
                throw new AgentToolError('bad_params', 'Pass profiles, preset, weights or direction.');
            }
            const rev = revOf(args.rev);
            if (rev !== undefined) params.rev = rev;
            return studioCall('profiles.split', params, 'split view');
        },
        window_set: async args => {
            if (typeof args.area !== 'string' || !WINDOW_AREAS.includes(args.area)) {
                throw new AgentToolError('bad_params', `area is one of ${WINDOW_AREAS.join(', ')}.`);
            }
            const rev = revOf(args.rev);
            return studioCall(
                'window.place',
                rev === undefined ? { area: args.area } : { area: args.area, rev },
                'window placement'
            );
        },
    };

    const callTool = async (params: Record<string, unknown>): Promise<unknown> => {
        const name = typeof params.name === 'string' ? params.name : '';
        const args = isRecord(params.arguments) ? params.arguments : {};
        const own = Object.hasOwn(hubTools, name) ? hubTools[name] : undefined;
        if (own) {
            try {
                return toolResult(await own(args));
            } catch (error) {
                return toolError(error);
            }
        }
        try {
            const dir = await target(args);
            const upstream = await upstreamFor(dir, true);
            const { [PROFILE_PARAM]: _dropped, ...rest } = args;
            return await upstream.request('tools/call', { name, arguments: rest }, 0);
        } catch (error) {
            return toolError(error);
        }
    };

    const answer = async (id: unknown, method: string, params: unknown): Promise<void> => {
        const input = isRecord(params) ? params : {};
        if (method === 'initialize') {
            await toolsWithin(firstListWaitMs);
            const asked = input.protocolVersion;
            write({
                id,
                result: {
                    protocolVersion: typeof asked === 'string' ? asked : DEFAULT_PROTOCOL,
                    capabilities: { tools: { listChanged: true }, experimental: { 'claude/channel': {} } },
                    serverInfo: { name: HUB_NAME, version },
                    instructions: [instructions, HUB_INSTRUCTIONS_SUFFIX].filter(Boolean).join(' '),
                },
            });
            void connectAll();
            timer ??= setInterval(() => void connectAll(), rescanMs);
            timer.unref?.();
            return;
        }
        if (method === 'ping') return write({ id, result: {} });
        if (method === 'tools/list') {
            const tools = engineTools ?? (await toolsWithin(firstListWaitMs));
            if (!tools) listedWithoutEngine = true;
            return write({ id, result: { tools: [...(tools ?? []), ...HUB_TOOLS] } });
        }
        if (method === 'tools/call') return write({ id, result: await callTool(input) });
        write({ id, error: { code: -32601, message: `unknown method ${method}` } });
    };

    return {
        handle: async line => {
            let request: unknown;
            try {
                request = JSON.parse(line);
            } catch {
                return write({ id: null, error: { code: -32700, message: 'parse error' } });
            }
            if (!isRecord(request) || typeof request.method !== 'string') {
                return write({ id: null, error: { code: -32600, message: 'invalid request' } });
            }
            if (!('id' in request)) return;
            await answer(request.id ?? null, request.method, request.params);
        },
        dispose: () => {
            disposed = true;
            if (timer) clearInterval(timer);
            for (const upstream of upstreams.values()) upstream.close();
            upstreams.clear();
        },
    };
};
