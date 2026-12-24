import { isMessageEvent } from './events';
import type { AgentEvent, AgentMessageEvent, EventKind } from './events';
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

const kindOf = (event: AgentMessageEvent, pushesRoom: (channelId: string) => boolean): EventKind | undefined =>
    event.message.kinds.find(kind => PUSHED_KINDS.includes(kind)) ??
    (event.message.kinds.includes('room') && pushesRoom(event.message.channelId) ? 'room' : undefined);

export const channelNotice = (
    event: AgentEvent,
    pushesRoom: (channelId: string) => boolean = () => false
): ChannelNotice | null => {
    if (!isMessageEvent(event) || event.own) return null;
    const kind = kindOf(event, pushesRoom);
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
