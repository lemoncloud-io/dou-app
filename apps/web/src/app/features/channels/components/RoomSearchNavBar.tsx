import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';

import { cn } from '@chatic/design-system-primitives';
import { IconButton } from '@chatic/design-system-components-mobile';

interface RoomSearchNavBarProps {
    total: number;
    listed: number;
    index: number | null;
    hasQuery: boolean;
    isSearching: boolean;
    canGoOlder: boolean;
    canGoNewer: boolean;
    onOlder: () => void;
    onNewer: () => void;
    isThreadReply?: boolean;
    onOpenThread?: () => void;
}

const SPRING_IN = 'duration-300 ease-spring animate-in fade-in-0 motion-reduce:animate-none';

export const RoomSearchNavBar = ({
    total,
    listed,
    index,
    hasQuery,
    isSearching,
    canGoOlder,
    canGoNewer,
    onOlder,
    onNewer,
    isThreadReply = false,
    onOpenThread,
}: RoomSearchNavBarProps) => {
    const { t } = useTranslation();
    const [shown, setShown] = useState({ index, direction: 'none' as 'older' | 'newer' | 'none' });
    if (shown.index !== index) {
        setShown({
            index,
            direction: index === null || shown.index === null ? 'none' : index > shown.index ? 'older' : 'newer',
        });
    }

    const status = !hasQuery
        ? t('search.roomScopeHint')
        : total === 0
          ? isSearching
              ? t('search.searching')
              : listed > 0
                ? t('chat.search.listOnly', { count: listed })
                : t('chat.search.none')
          : index === null
            ? t('chat.search.count', { count: total })
            : t('chat.search.position', { index: index + 1, total });

    return (
        <div
            data-testid="room-search-nav"
            className="flex items-center gap-2 rounded-2xl border border-border bg-background py-1.5 pl-4 pr-1.5 shadow-sm duration-300 ease-spring animate-in fade-in-0 slide-in-from-bottom-3 motion-reduce:animate-none"
        >
            <span
                role="status"
                className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-[14px] text-description"
            >
                <span
                    key={`${index ?? 'none'}:${status}`}
                    className={cn(
                        'min-w-0 truncate',
                        shown.direction !== 'none' && SPRING_IN,
                        shown.direction === 'older' && 'slide-in-from-top-2',
                        shown.direction === 'newer' && 'slide-in-from-bottom-2'
                    )}
                >
                    {status}
                </span>
                {index !== null && isThreadReply && <span className="sr-only">{t('chat.search.threadReplyStep')}</span>}
            </span>
            {index !== null && isThreadReply && onOpenThread && (
                <button
                    type="button"
                    onClick={onOpenThread}
                    data-testid="room-search-open-thread"
                    className={cn(
                        'flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-primary pl-3 pr-2 text-[13px] font-semibold text-primary-foreground active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        SPRING_IN,
                        'zoom-in-90'
                    )}
                >
                    {t('chat.search.openInThread')}
                    <ChevronRight size={16} aria-hidden />
                </button>
            )}
            <IconButton
                icon={<ChevronUp size={20} />}
                label={t('chat.search.older')}
                size={40}
                onClick={onOlder}
                disabled={!canGoOlder}
            />
            <IconButton
                icon={<ChevronDown size={20} />}
                label={t('chat.search.newer')}
                size={40}
                onClick={onNewer}
                disabled={!canGoNewer}
            />
        </div>
    );
};
