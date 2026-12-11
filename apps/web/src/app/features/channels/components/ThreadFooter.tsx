import { useTranslation } from 'react-i18next';

import { DefaultAvatar, ImageAvatar } from '@chatic/design-system-components-mobile';
import { ThreadSummary } from '@chatic/design-system-chat-mobile';
import { cn } from '@chatic/design-system-primitives';

import { HighlightText } from '../../search/components/HighlightText';

import type { ThreadMeta } from '../utils/buildThread';
import { lastChatPreview } from '../utils/lastChatPreview';

const MAX_REPLIER_AVATARS = 2;

export interface ThreadSearchMatch {
    text: string;
    query: string;
    onOpen: () => void;
}

interface ThreadFooterProps {
    meta: ThreadMeta;
    unseenCount: number;
    mentionsMe?: boolean;
    searchMatch?: ThreadSearchMatch;
    nameOf?: (userId: string) => string;
    onOpen: () => void;
    avatarOf?: (userId: string) => string | undefined;
    formatTime?: (date: Date) => string;
    align?: 'start' | 'end';
}

export const ThreadFooter = ({
    meta,
    unseenCount,
    mentionsMe,
    searchMatch,
    nameOf,
    onOpen,
    avatarOf,
    formatTime,
    align = 'start',
}: ThreadFooterProps) => {
    const { t } = useTranslation();

    const avatars = meta.repliers.slice(0, MAX_REPLIER_AVATARS).map(replier => {
        const src = avatarOf?.(replier.id) ?? replier.thumbnail;
        return src ? (
            <ImageAvatar key={replier.id} src={src} alt="" size={20} className="ring-1 ring-background" />
        ) : (
            <DefaultAvatar key={replier.id} size={20} className="ring-1 ring-background" />
        );
    });

    const last = meta.lastReply;
    const lastText = last ? lastChatPreview({ ...last, parentId: undefined }, t) : '';
    const lastName = last?.ownerId ? nameOf?.(last.ownerId) : undefined;
    const preview =
        unseenCount > 0 && lastText
            ? lastName
                ? t('chat.thread.lastReply', { name: lastName, text: lastText })
                : lastText
            : undefined;

    const summary = (
        <ThreadSummary
            avatars={avatars}
            replyLabel={t('chat.thread.replyCount', { count: meta.count })}
            newReplyLabel={unseenCount > 0 ? t('chat.thread.newReplyCount', { count: unseenCount }) : undefined}
            mentionLabel={unseenCount > 0 && mentionsMe ? t('chat.thread.mentionsMe') : undefined}
            preview={preview}
            time={meta.lastReplyAt ? formatTime?.(new Date(meta.lastReplyAt)) : undefined}
            align={align}
            onClick={onOpen}
            aria-label={t('chat.thread.openThread', { count: meta.count })}
        />
    );

    if (!searchMatch) return summary;

    const end = align === 'end';
    return (
        <div
            data-thread-search-match
            className={cn(
                'flex max-w-full flex-col gap-1 rounded-xl bg-primary/[0.06] p-1.5 ring-1 ring-primary/40 duration-300 ease-spring animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none',
                end ? 'origin-top-right items-end' : 'origin-top-left items-start'
            )}
        >
            {summary}
            <button
                type="button"
                onClick={searchMatch.onOpen}
                className={cn(
                    'flex min-h-6 max-w-full items-center gap-1.5 rounded-md px-1 py-1 text-left active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    end && 'flex-row-reverse'
                )}
            >
                <span className="shrink-0 rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold leading-[14px] text-primary-foreground">
                    {t('chat.search.matchInThread')}
                </span>
                <HighlightText
                    text={searchMatch.text}
                    query={searchMatch.query}
                    className="min-w-0 truncate text-[11px] leading-[14px] text-description"
                />
            </button>
        </div>
    );
};
