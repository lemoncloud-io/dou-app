import type { ClientChatView } from '../types';

export const STUCK_TEXT_MS = 60_000;

export const stuckAtOf = (message: ClientChatView): number | undefined =>
    message.isPending && !message.upload$$?.length && message.createdAtMs !== undefined
        ? message.createdAtMs + STUCK_TEXT_MS
        : undefined;

export const isStuckText = (message: ClientChatView, now: number): boolean => {
    const at = stuckAtOf(message);
    return at !== undefined && now >= at;
};

export const receiptRowOf = (messages: readonly ClientChatView[], now: number): ClientChatView | undefined => {
    let last: ClientChatView | undefined;
    for (const message of messages) {
        if (!message.isOwner || message.isSystem || message.isFailed) continue;
        if (message.isPending) {
            if (!isStuckText(message, now)) last = message;
        } else if (message.chatNo !== undefined && !last?.isPending && message.chatNo > (last?.chatNo ?? -1)) {
            last = message;
        }
    }
    return last;
};
