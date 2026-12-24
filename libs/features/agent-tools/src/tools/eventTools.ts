import { asParams, clampedInt, optionalInt } from '../params';
import { objectSchema } from '../toolTypes';
import type { ToolContext, ToolDef } from '../toolTypes';

const MAX_WAIT_MS = 60_000;
const DEFAULT_WAIT_MS = 30_000;

export const eventTools = (context: ToolContext): ToolDef[] => [
    {
        name: 'events_list',
        description:
            'List events after a cursor: mentions of me, direct messages, thread replies to me, and new messages in allowed rooms. An event of kind gap names message numbers of a room that were not delivered: read them with messages_read, before = to + 1, then before lowered by limit until it reaches from, keeping only the numbers from before - limit to before - 1 that lie inside the gap. lost names sequence numbers the log no longer keeps. status on the page is the current state of the source. An event of kind status says the source changed state for a scope (cloudId, userId): catching-up, ready, disconnected, or invalidated with a reason (signed-out, account-changed, cloud-changed, or room-left with a channelId, which ends that room only); after an invalidated scope, drop what you hold for it. includeOwn also lists my own messages, marked own; parentId is the thread root, or null for a message that is not a reply.',
        inputSchema: objectSchema({
            since: { type: 'integer' },
            limit: { type: 'integer' },
            tail: { type: 'boolean' },
            includeOwn: { type: 'boolean' },
        }),
        async handler(input) {
            const params = asParams(input);
            context.authorize({ kind: 'read' });
            return context.events.since({
                since: optionalInt(params, 'since') ?? 0,
                limit: clampedInt(params, 'limit', 50, 1, 200),
                tail: params.tail === true,
                includeOwn: params.includeOwn === true,
            });
        },
    },
    {
        name: 'events_wait',
        description:
            'Wait up to timeoutMs (max 60000) for events after a cursor, then return them with the new cursor. Events of kind gap and status, lost and includeOwn mean the same as in events_list.',
        inputSchema: objectSchema({
            since: { type: 'integer' },
            limit: { type: 'integer' },
            timeoutMs: { type: 'integer' },
            includeOwn: { type: 'boolean' },
        }),
        async handler(input) {
            const params = asParams(input);
            context.authorize({ kind: 'read' });
            const page = await context.events.wait(
                {
                    since: optionalInt(params, 'since') ?? 0,
                    limit: clampedInt(params, 'limit', 50, 1, 200),
                    includeOwn: params.includeOwn === true,
                },
                clampedInt(params, 'timeoutMs', DEFAULT_WAIT_MS, 0, MAX_WAIT_MS)
            );
            context.authorize({ kind: 'read' });
            return page;
        },
    },
];
