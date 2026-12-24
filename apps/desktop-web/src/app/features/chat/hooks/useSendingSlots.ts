import { runtime, type DomainChat } from '@chatic/runtime-react';

export interface SendingSlots {
    ratioOf: (slot: number | undefined) => number | undefined;
    previewOf: (slot: number | undefined) => string | undefined;
}

export const useSendingSlots = ({ id, tempId }: Pick<DomainChat, 'id' | 'tempId'>): SendingSlots => {
    const ratios = runtime.data.useImageSendProgress(id);
    const previews = runtime.data.useSentImagePreviews(tempId);
    return {
        ratioOf: slot => (ratios ? (slot === undefined ? undefined : ratios[slot]) : previews ? 1 : undefined),
        previewOf: slot => (slot === undefined ? undefined : previews?.[slot] || undefined),
    };
};
