import { useTranslation } from 'react-i18next';

import { runtime, RELAY_CLOUD_ID } from '@chatic/runtime-react';
import type { DomainChat } from '@chatic/runtime-react';
import { toast } from '@chatic/design-system-primitives';

import { buildMessageLink } from '../../utils/messageLink';
import { toastFailure } from '../../../../shared';

export const useCopyMessageLink = ({
    chatNo,
    channelId,
    parentId,
}: Pick<DomainChat, 'chatNo' | 'channelId' | 'parentId'>): (() => void) | undefined => {
    const { t } = useTranslation();
    if (chatNo == null || !channelId) return undefined;
    return () => {
        const { cloud } = runtime.session.getGlobalSessionContext();
        const link = buildMessageLink({
            cloudId: cloud.cloudId || RELAY_CLOUD_ID,
            placeId: cloud.siteId ?? '',
            channelId,
            chatNo,
            ...(parentId ? { rootId: parentId } : {}),
        });
        void navigator.clipboard.writeText(link).then(
            () => toast({ description: t('chat.file.linkCopied') }),
            (error: unknown) => toastFailure(t('chat.file.copyLinkFailed'), error)
        );
    };
};
