import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';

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
}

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
}: RoomSearchNavBarProps) => {
    const { t } = useTranslation();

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
            className="flex items-center gap-2 rounded-2xl border border-border bg-background py-1.5 pl-4 pr-1.5 shadow-sm duration-200 animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none"
        >
            <span role="status" className="min-w-0 flex-1 truncate text-[14px] text-description">
                {status}
            </span>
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
