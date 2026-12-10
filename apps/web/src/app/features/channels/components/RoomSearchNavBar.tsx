import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';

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

const ARROW =
    'flex size-10 items-center justify-center rounded-xl bg-secondary text-foreground active:opacity-70 disabled:opacity-35';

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
            <button
                type="button"
                onClick={onOlder}
                disabled={!canGoOlder}
                aria-label={t('chat.search.older')}
                className={ARROW}
            >
                <ChevronUp size={20} />
            </button>
            <button
                type="button"
                onClick={onNewer}
                disabled={!canGoNewer}
                aria-label={t('chat.search.newer')}
                className={ARROW}
            >
                <ChevronDown size={20} />
            </button>
        </div>
    );
};
