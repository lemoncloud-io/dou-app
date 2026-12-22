import {
    IMAGE_MESSAGE_SLOT_MAX,
    judgeChatAttachments,
    type ChatAttachmentSource,
    type ShellFileRef,
} from '@chatic/runtime-react';

import { PHONE_SENDS } from '../../../utils/phoneSends';
import type { ResendAttachment } from '../../channels/utils/messageActions';
import type { SendFiles } from '../hooks/useShareSend';
import type { ShareDestination } from '../hooks/useShareDestinations';

interface MessageSharePlan {
    accepted: ResendAttachment[];
    leftOut: number;
}

const asJudged = (attachment: ResendAttachment): ShellFileRef & { attachment: ResendAttachment } => ({
    uri: attachment.url,
    name: attachment.name ?? '',
    type: attachment.contentType ?? '',
    size: attachment.size ?? 0,
    kind: attachment.contentType?.startsWith('video/') ? 'video' : 'file',
    attachment,
});

export const planMessageShare = (attachments: readonly ResendAttachment[]): MessageSharePlan => {
    const { accepted, rejected } = judgeChatAttachments(attachments.map(asJudged), IMAGE_MESSAGE_SLOT_MAX, PHONE_SENDS);
    return { accepted: accepted.map(item => item.attachment), leftOut: rejected.length };
};

interface MessageShareSendInput {
    destinations: readonly ShareDestination[];
    text: string;
    note: string;
    files: readonly ChatAttachmentSource[];
    senderOf: (channelId: string) => SendFiles | undefined;
    sendText: (destination: ShareDestination, content: string) => Promise<unknown>;
}

interface MessageShareRoomResult {
    destination: ShareDestination;
    ok: boolean;
    error?: unknown;
}

const sendToRoom = async (
    destination: ShareDestination,
    { text, note, files, senderOf, sendText }: Omit<MessageShareSendInput, 'destinations'>
): Promise<void> => {
    const trimmedNote = note.trim();
    if (trimmedNote) await sendText(destination, trimmedNote);
    if (files.length === 0) {
        if (text) await sendText(destination, text);
        return;
    }
    const sendFiles = senderOf(destination.id);
    if (!sendFiles) throw new Error('share: the room has no sender mounted');
    await sendFiles([...files], text ? { content: text } : {});
};

export const sendMessageShare = async ({
    destinations,
    ...input
}: MessageShareSendInput): Promise<MessageShareRoomResult[]> => {
    const settled = await Promise.allSettled(destinations.map(destination => sendToRoom(destination, input)));
    return settled.map((outcome, at) =>
        outcome.status === 'fulfilled'
            ? { destination: destinations[at], ok: true }
            : { destination: destinations[at], ok: false, error: outcome.reason }
    );
};
