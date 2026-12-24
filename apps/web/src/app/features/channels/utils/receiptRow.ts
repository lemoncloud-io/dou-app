import type { ClientChatView } from '../types';

export const STUCK_TEXT_MS = 60_000;

export const isStuckText = (message: ClientChatView, now = Date.now()): boolean =>
    !!message.isPending &&
    !message.upload$$?.length &&
    message.createdAtMs !== undefined &&
    now - message.createdAtMs > STUCK_TEXT_MS;

export const receiptRowOf = (messages: readonly ClientChatView[], now = Date.now()): ClientChatView | undefined => {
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
