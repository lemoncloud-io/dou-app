import type { AgentBackend, AgentImagesPort } from './backend';
import type { EventLog } from './events';
import type { Action } from './gate';
import type { Settings } from './settings';
import type { SocketEventLog } from './socketEvents';

export interface ToolAnnotations {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
}

export interface ToolDef {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations?: ToolAnnotations;
    handler: (params: unknown) => Promise<unknown>;
}

export interface ToolContext {
    backend: AgentBackend;
    images?: AgentImagesPort;
    events: EventLog;
    socketEvents: SocketEventLog;
    settings: () => Settings;
    authorize: (action: Action) => Settings;
    meter: () => void;
}

export const objectSchema = (
    properties: Record<string, unknown>,
    required: string[] = []
): Record<string, unknown> => ({
    type: 'object',
    properties,
    required,
});

export const CHANNEL_ID = { type: 'string' };

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };

export const POSTS: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

export const READ_TOOL_NAMES = [
    'clouds_list',
    'rooms_list',
    'messages_read',
    'thread_read',
    'messages_search',
    'unread_digest',
    'room_members',
    'settings_get',
    'events_list',
    'events_wait',
    'socket_events',
] as const;

export const POST_TOOL_NAMES = ['message_send', 'thread_reply', 'reaction_set', 'mention_send', 'image_send'] as const;
