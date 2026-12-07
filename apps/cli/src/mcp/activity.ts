import { randomUUID } from 'node:crypto';

import { AgentToolError, toolErrorBody } from '@chatic/agent-tools';
import type { ToolDef } from '@chatic/agent-tools';

import type { RpcMethod } from './server';

export type ActivityKind = 'read' | 'post' | 'screen' | 'other';

export interface ActivityEntry {
    id: string;
    at: number;
    tool: string;
    kind: ActivityKind;
    room?: string;
    ok: boolean;
    error?: string;
    origin?: string;
}

export type ActivityRecord = Omit<ActivityEntry, 'id'>;

export interface ActivityLog {
    record: (entry: ActivityRecord) => void;
    list: () => ActivityEntry[];
    remove: (ids: readonly string[]) => number;
    clear: () => number;
}

export const ACTIVITY_LIMIT = 200;

export const createActivityLog = (limit = ACTIVITY_LIMIT, boot = randomUUID().slice(0, 8)): ActivityLog => {
    let entries: ActivityEntry[] = [];
    let next = 0;
    return {
        record: entry => {
            next += 1;
            entries.push({ id: `${boot}-${next}`, ...entry });
            if (entries.length > limit) entries.splice(0, entries.length - limit);
        },
        list: () => [...entries].reverse(),
        remove: ids => {
            const before = entries.length;
            entries = entries.filter(entry => !ids.includes(entry.id));
            return before - entries.length;
        },
        clear: () => {
            const before = entries.length;
            entries = [];
            return before;
        },
    };
};

export const kindOf = (tool: ToolDef): ActivityKind => {
    if (tool.annotations?.readOnlyHint) return 'read';
    if (tool.annotations?.openWorldHint) return 'post';
    return 'other';
};

const roomOf = (params: unknown): string | undefined => {
    if (typeof params !== 'object' || params === null) return undefined;
    const room = (params as Record<string, unknown>).channelId;
    return typeof room === 'string' ? room : undefined;
};

export interface RecordOptions {
    now?: () => number;
    kind?: ActivityKind;
}

export const recordedTools = (tools: ToolDef[], log: ActivityLog, options: RecordOptions = {}): ToolDef[] =>
    tools.map(tool => {
        const now = options.now ?? Date.now;
        const kind = options.kind ?? kindOf(tool);
        return {
            ...tool,
            handler: async params => {
                const room = roomOf(params);
                const base = { at: now(), tool: tool.name, kind, ...(room ? { room } : {}) };
                try {
                    const value = await tool.handler(params);
                    log.record({ ...base, ok: true });
                    return value;
                } catch (error) {
                    log.record({ ...base, ok: false, error: toolErrorBody(error).code });
                    throw error;
                }
            },
        };
    });

const limitOf = (params: unknown): number => {
    const limit = typeof params === 'object' && params !== null ? (params as Record<string, unknown>).limit : undefined;
    return typeof limit === 'number' && limit > 0 ? Math.min(Math.floor(limit), ACTIVITY_LIMIT) : 50;
};

const MAX_DELETE_IDS = 500;

export const activityDelete = (log: ActivityLog, params: unknown): number => {
    const input = typeof params === 'object' && params !== null ? (params as Record<string, unknown>) : {};
    if (input.all === true) return log.clear();
    const ids = input.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.some(id => typeof id !== 'string' || !id)) {
        throw new AgentToolError('bad_params', 'give ids (a list of activity ids) or all: true');
    }
    if (ids.length > MAX_DELETE_IDS) throw new AgentToolError('bad_params', `ids has more than ${MAX_DELETE_IDS}`);
    return log.remove(ids as string[]);
};

export const activityMethods = (log: ActivityLog): Record<string, RpcMethod> => ({
    'dou/activity': async params => ({ entries: log.list().slice(0, limitOf(params)) }),
    'dou/activity/delete': async params => ({ deleted: activityDelete(log, params) }),
});
