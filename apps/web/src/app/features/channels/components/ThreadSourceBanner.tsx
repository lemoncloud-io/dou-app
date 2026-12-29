import { useTranslation } from 'react-i18next';

import { Button } from '@chatic/design-system-components-mobile';
import type { DomainChannel } from '@chatic/runtime-react';

import { useChannelTitle } from '../hooks/useChannelTitle';

interface ThreadSourceBannerProps {
    channel: DomainChannel | null | undefined;
    joinNick?: string;
    peerNick?: string;
    peerCloudName?: string;
    rootAt?: number;
    onOpenInRoom?: () => void;
}

export const ThreadSourceBanner = ({
    channel,
    joinNick,
    peerNick,
    peerCloudName,
    rootAt,
    onOpenInRoom,
}: ThreadSourceBannerProps) => {
    const { t, i18n } = useTranslation();
    const roomTitle = useChannelTitle(channel, { joinNick, peerNick, peerCloudName });
    const date = rootAt
        ? new Date(rootAt).toLocaleDateString(i18n?.language === 'ko' ? 'ko-KR' : 'en-US', {
              ...(new Date(rootAt).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }),
              month: 'long',
              day: 'numeric',
          })
        : undefined;

    return (
        <div
            data-testid="thread-source"
            className="flex items-center gap-3 border-b border-border bg-background px-4 py-2.5 duration-200 animate-in fade-in-0 motion-reduce:animate-none"
        >
            <p className="min-w-0 flex-1 text-caption leading-snug text-muted-foreground">
                {date
                    ? t('chat.thread.source', { room: roomTitle, date })
                    : t('chat.thread.sourceUndated', { room: roomTitle })}
            </p>
            {onOpenInRoom && (
                <Button size="sm" onClick={onOpenInRoom} className="shrink-0">
                    {t('chat.thread.openInRoom')}
                </Button>
            )}
        </div>
    );
};
