import { toolErrorBody } from '@chatic/agent-tools';
import type { ToolDef } from '@chatic/agent-tools';

import type { RpcMethod } from './server';

export type ActivityKind = 'read' | 'post' | 'screen' | 'other';

export interface ActivityEntry {
    at: number;
    tool: string;
    kind: ActivityKind;
    room?: string;
    ok: boolean;
    error?: string;
    origin?: string;
}

export interface ActivityLog {
    record: (entry: ActivityEntry) => void;
    list: () => ActivityEntry[];
}

export const ACTIVITY_LIMIT = 200;

export const createActivityLog = (limit = ACTIVITY_LIMIT): ActivityLog => {
    const entries: ActivityEntry[] = [];
    return {
        record: entry => {
            entries.push(entry);
            if (entries.length > limit) entries.splice(0, entries.length - limit);
        },
        list: () => [...entries].reverse(),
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

export const activityMethods = (log: ActivityLog): Record<string, RpcMethod> => ({
    'dou/activity': async params => ({ entries: log.list().slice(0, limitOf(params)) }),
});
