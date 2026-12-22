import { chatMediaItems, isPendingUploadSlot, type ChatFileSlot } from '@chatic/runtime-react';

import type { ClientChatView } from '../types';

type ActionTarget = Pick<ClientChatView, 'content' | 'upload$$' | 'chatNo' | 'hidden'>;

export const hasMessageText = (message: ActionTarget): boolean => !!message.content?.trim();

export const canOpenMessageActions = (message: ActionTarget): boolean => {
    if (message.hidden) return false;
    if (hasMessageText(message)) return true;
    return (message.upload$$?.length ?? 0) > 0 && !!message.chatNo;
};

export const shareableFile = (
    message: Pick<ClientChatView, 'cid' | 'upload$$' | 'chatNo' | 'hidden'>
): ChatFileSlot | undefined => {
    if (message.hidden || !message.chatNo) return undefined;
    return chatMediaItems(message.cid, message.upload$$).files.find(
        file => file.state === 'ready' && !!file.url && !file.audio
    );
};

export const audioFileOf = (
    message: Pick<ClientChatView, 'cid' | 'upload$$' | 'chatNo' | 'hidden'>
): ChatFileSlot | undefined => {
    if (message.hidden || !message.chatNo) return undefined;
    return chatMediaItems(message.cid, message.upload$$).files.find(
        file => file.audio && file.state === 'ready' && !!file.url
    );
};

export interface ResendAttachment extends ChatFileSlot {
    readonly url: string;
    readonly preview?: string;
}

export const resendableAttachments = (
    message: Pick<ClientChatView, 'cid' | 'upload$$' | 'chatNo' | 'hidden'>
): ResendAttachment[] => {
    if (message.hidden || !message.chatNo) return [];
    return (message.upload$$ ?? []).flatMap((slot, index): ResendAttachment[] => {
        if (isPendingUploadSlot(slot) || slot.status === 'failed' || slot.error || !slot.orgUrl) return [];
        return [
            {
                key: `${message.cid}/${slot.id ?? index}`,
                ...(slot.id ? { uploadId: slot.id } : {}),
                ...(slot.name ? { name: slot.name } : {}),
                ...(slot.contentSize !== undefined ? { size: slot.contentSize } : {}),
                ...(slot.contentType ? { contentType: slot.contentType } : {}),
                ...(slot.thumbUrl ? { preview: slot.thumbUrl } : {}),
                url: slot.orgUrl,
                state: 'ready',
            },
        ];
    });
};

export const canShareMessage = (
    message: Pick<ClientChatView, 'cid' | 'content' | 'upload$$' | 'chatNo' | 'hidden'>
): boolean =>
    !message.hidden && !!message.chatNo && (hasMessageText(message) || resendableAttachments(message).length > 0);
