import type { DomainChat } from '@chatic/data-model';

export const REMEMBERED_SEND_TIMES = 500;

const sendTimes = new Map<string, number>();

export const messageGroupTime = (
    chat: Partial<Pick<DomainChat, 'tempId' | 'isPending' | 'createdAt' | 'createdAtMs'>>
): number => {
    const time = chat.createdAtMs ?? chat.createdAt ?? 0;
    if (!chat.tempId) return time;
    if (!chat.isPending) return sendTimes.get(chat.tempId) ?? time;
    sendTimes.delete(chat.tempId);
    sendTimes.set(chat.tempId, time);
    if (sendTimes.size > REMEMBERED_SEND_TIMES) sendTimes.delete(sendTimes.keys().next().value as string);
    return time;
};
