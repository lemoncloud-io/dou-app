import { useEffect, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, List } from 'lucide-react';

import { SearchInput } from '@chatic/design-system-components-mobile';

interface RoomSearchHeaderProps {
    query: string;
    onQueryChange: (value: string) => void;
    onSubmit: () => void;
    onCancel: () => void;
    onSearchOtherRooms: () => void;
    listCount: number;
    onShowList: () => void;
    isListOpen: boolean;
    inputRef?: RefObject<HTMLInputElement | null>;
}

const OPEN_LAYER = '[data-state="open"]:is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])';

const CHIP =
    'flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium active:opacity-70 duration-150 animate-in fade-in-0 motion-reduce:animate-none';

export const RoomSearchHeader = ({
    query,
    onQueryChange,
    onSubmit,
    onCancel,
    onSearchOtherRooms,
    listCount,
    onShowList,
    isListOpen,
    inputRef,
}: RoomSearchHeaderProps) => {
    const { t } = useTranslation();
    const containerRef = useRef<HTMLDivElement>(null);

    // ratchet-allow useEffect -- native back reaches the open search as an Escape keydown on the document
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || isListOpen) return;
            const layers = document.querySelectorAll(OPEN_LAYER);
            if (layers[layers.length - 1] !== containerRef.current) return;
            onCancel();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onCancel, isListOpen]);

    return (
        <div
            ref={containerRef}
            role="dialog"
            aria-modal="false"
            aria-label={t('chat.search.mode')}
            data-state="open"
            data-testid="room-search-header"
            className="flex flex-col gap-2 border-b border-border bg-background px-3 pb-2 pt-[calc(var(--safe-top,0px)+0.5rem)] duration-200 animate-in fade-in-0 motion-reduce:animate-none"
        >
            <SearchInput
                ref={inputRef}
                value={query}
                onChange={onQueryChange}
                placeholder={t('search.roomPlaceholder')}
                label={t('search.roomPlaceholder')}
                enterKeyHint="search"
                autoFocus
                onKeyDown={event => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    onSubmit();
                    event.currentTarget.blur();
                }}
                trailing={
                    <button
                        type="button"
                        onClick={onCancel}
                        className="h-11 shrink-0 px-2 text-[15px] font-semibold text-foreground active:opacity-70"
                    >
                        {t('common.cancel')}
                    </button>
                }
            />
            <div className="flex items-center gap-2 overflow-x-auto">
                <button
                    type="button"
                    onClick={onSearchOtherRooms}
                    className={`${CHIP} border-chip-border bg-chip-surface text-label`}
                >
                    {t('chat.search.otherRooms')}
                    <ChevronRight size={14} aria-hidden />
                </button>
                {listCount > 0 && (
                    <button
                        type="button"
                        onClick={onShowList}
                        className={`${CHIP} border-transparent bg-primary text-primary-foreground`}
                    >
                        <List size={14} aria-hidden />
                        {t('chat.search.showList', { count: listCount })}
                    </button>
                )}
            </div>
        </div>
    );
};
