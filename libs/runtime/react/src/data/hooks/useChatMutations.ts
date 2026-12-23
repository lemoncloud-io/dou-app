import { useCallback, useState } from 'react';

import { RELAY_CLOUD_ID, toMentionBody, type ChatSendPayload, type DomainChat } from '@chatic/data-model';
import { getCloudRepositories, sendChatInCloud, type ChatOutbox } from '@chatic/runtime/api/data';

import { beginUserFeedActivity } from './userFeedActivity';
import { useRuntimeRepositories } from './useRuntimeRepositories';

export interface ChatSendTrace {
    end(outcome: 'ok' | 'error'): void;
}

export interface ChatMutationsOptions {
    outbox?: () => ChatOutbox | null;
    traceSend?: (send: { reply: boolean }) => ChatSendTrace;
}

const NO_OPTIONS: ChatMutationsOptions = {};

const EMPTY_IDS: ReadonlySet<string> = new Set();

const withoutId = (ids: ReadonlySet<string>, id: string): ReadonlySet<string> => {
    const next = new Set(ids);
    next.delete(id);
    return next;
};

const cloudOf = (message: DomainChat): string => message.cid || RELAY_CLOUD_ID;

const staleIdOf = (message: DomainChat): string | undefined => message.id ?? message.tempId;

const retriesInFlight = new Map<string, Promise<DomainChat>>();

const onceInFlight = (key: string | undefined, start: () => Promise<DomainChat>): Promise<DomainChat> => {
    if (!key) return start();
    const running = retriesInFlight.get(key);
    if (running) return running;
    const started = start().finally(() => {
        if (retriesInFlight.get(key) === started) retriesInFlight.delete(key);
    });
    retriesInFlight.set(key, started);
    return started;
};

const toResendPayload = (row: DomainChat): ChatSendPayload => {
    const parentId = row.parentId && !row.parentId.includes(':') ? `${row.channelId}:${row.parentId}` : row.parentId;
    const mention = toMentionBody(row.mention$);
    return {
        channelId: row.channelId,
        content: row.content ?? '',
        ...(row.contentType ? { contentType: row.contentType } : {}),
        ...(parentId ? { parentId } : {}),
        ...(mention ? { mention } : {}),
    };
};

export const useChatMutations = ({ outbox, traceSend }: ChatMutationsOptions = NO_OPTIONS) => {
    const { chat: chatRepository } = useRuntimeRepositories();
    const [isSending, setIsSending] = useState(false);
    const [editingIds, setEditingIds] = useState<ReadonlySet<string>>(EMPTY_IDS);
    const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(EMPTY_IDS);

    const sendMessage = useCallback(
        (cid: string, payload: ChatSendPayload): Promise<DomainChat> => {
            if (!payload.channelId || !payload.content) {
                return Promise.reject(new Error('channelId and content are required'));
            }
            setIsSending(true);
            const trace = traceSend?.({ reply: !!payload.parentId });
            const endActivity = beginUserFeedActivity();
            return sendChatInCloud(cid, payload)
                .then(
                    chat => {
                        trace?.end('ok');
                        return chat;
                    },
                    error => {
                        trace?.end('error');
                        throw error;
                    }
                )
                .finally(() => {
                    endActivity();
                    setIsSending(false);
                });
        },
        [traceSend]
    );

    const deleteMessage = useCallback((cid: string, messageId: string): Promise<void> => {
        if (!messageId) return Promise.resolve();
        return getCloudRepositories(cid).chat.cacheDelete(messageId);
    }, []);

    const retryMessage = useCallback(
        (message: DomainChat): Promise<DomainChat> => {
            const payload = toResendPayload(message);
            if (!payload.channelId || !payload.content) {
                return Promise.reject(new Error('channelId and content are required'));
            }
            const cid = cloudOf(message);
            const staleId = staleIdOf(message);
            return onceInFlight(staleId && `${cid}|${staleId}`, async () => {
                if (staleId) {
                    outbox?.()?.remove(staleId);
                    await getCloudRepositories(cid).chat.cacheDelete(staleId);
                }
                return sendMessage(cid, payload);
            });
        },
        [outbox, sendMessage]
    );

    const discardMessage = useCallback(
        (message: DomainChat): Promise<void> => {
            const staleId = staleIdOf(message);
            if (!staleId) return Promise.resolve();
            outbox?.()?.remove(staleId);
            return getCloudRepositories(cloudOf(message)).chat.cacheDelete(staleId);
        },
        [outbox]
    );

    const editMessage = useCallback(
        (messageId: string, content: string): Promise<DomainChat> => {
            if (!messageId) return Promise.reject(new Error('messageId is required'));
            setEditingIds(prev => new Set(prev).add(messageId));
            return chatRepository
                .updateChat({ id: messageId, content })
                .finally(() => setEditingIds(prev => withoutId(prev, messageId)));
        },
        [chatRepository]
    );

    const deleteServerMessage = useCallback(
        (messageId: string): Promise<DomainChat> => {
            if (!messageId) return Promise.reject(new Error('messageId is required'));
            setDeletingIds(prev => new Set(prev).add(messageId));
            return chatRepository
                .deleteChat({ id: messageId })
                .finally(() => setDeletingIds(prev => withoutId(prev, messageId)));
        },
        [chatRepository]
    );

    return {
        isPending: { send: isSending, edit: editingIds, deleteServer: deletingIds },
        sendMessage,
        retryMessage,
        deleteMessage,
        discardMessage,
        editMessage,
        deleteServerMessage,
    };
};
