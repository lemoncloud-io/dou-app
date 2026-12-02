import type { AgentEvent, EventKind } from './events';
import { wrapUntrusted } from './untrusted';

export const PUSHED_KINDS: readonly EventKind[] = ['mention', 'dm', 'thread_reply'];

export const CHANNEL_METHOD = 'notifications/claude/channel';

export interface ChannelNotice {
    content: string;
    meta: Record<string, string>;
}

const LABEL: Record<EventKind, string> = {
    mention: 'mentioned you',
    dm: 'sent you a direct message',
    thread_reply: 'replied in your thread',
    room: 'wrote',
};

export const channelNotice = (event: AgentEvent): ChannelNotice | null => {
    const kinds = event.message.kinds.filter(kind => PUSHED_KINDS.includes(kind));
    const kind = kinds[0];
    if (!kind) return null;
    const wrapped = wrapUntrusted(event.message) as { content: string; ownerName: string };
    const reply = event.message.parentId
        ? `thread_reply with channelId ${event.message.channelId} and parentId ${event.message.parentId}`
        : `thread_reply with channelId ${event.message.channelId} and parentId ${event.message.id}, or message_send to the room`;
    return {
        content: [
            `DoU: ${wrapped.ownerName} ${LABEL[kind]}.`,
            wrapped.content,
            `To answer, use ${reply}. Ask the person before sending anything they did not ask for.`,
        ].join('\n'),
        meta: {
            kind,
            seq: String(event.seq),
            room_id: event.message.channelId,
            message_id: event.message.id,
            sender_id: event.message.ownerId,
            ...(event.message.parentId ? { parent_id: event.message.parentId } : {}),
        },
    };
};
