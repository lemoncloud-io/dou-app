import { useTranslation } from 'react-i18next';

import { DefaultAvatar, ImageAvatar, TextLink } from '@chatic/design-system-components-mobile';
import { BottomSheet, ListRow } from '@chatic/design-system-patterns-mobile';

import { HighlightText } from '../../search/components/HighlightText';
import type { RoomSearchHit } from '../utils/roomSearchHits';

interface RoomSearchResultsSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    hits: RoomSearchHit[];
    query: string;
    nameOf: (userId: string) => string;
    avatarOf: (userId: string) => string | undefined;
    onPick: (hit: RoomSearchHit) => void;
    onSearchOtherRooms: () => void;
}

export const RoomSearchResultsSheet = ({
    open,
    onOpenChange,
    hits,
    query,
    nameOf,
    avatarOf,
    onPick,
    onSearchOtherRooms,
}: RoomSearchResultsSheetProps) => {
    const { t, i18n } = useTranslation();
    const locale = i18n?.language === 'ko' ? 'ko-KR' : 'en-US';
    const stamp = (value?: number) =>
        value ? new Date(value).toLocaleDateString(locale, { year: '2-digit', month: '2-digit', day: '2-digit' }) : '';

    return (
        <BottomSheet
            open={open}
            onOpenChange={onOpenChange}
            title={t('chat.search.listTitle', { count: hits.length })}
            description={t('search.roomScopeHint')}
            hideHeader
            showHandle
            className="h-[70vh] rounded-t-[32px]"
        >
            <div className="flex h-full flex-col" data-testid="room-search-list">
                <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-8">
                    <span className="text-[13px] font-medium text-description">
                        {t('chat.search.listTitle', { count: hits.length })}
                    </span>
                    <TextLink withChevron onClick={onSearchOtherRooms} className="shrink-0 text-[13px]">
                        {t('chat.search.otherRooms')}
                    </TextLink>
                </div>
                <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2">
                    {hits.map(hit => {
                        const avatar = hit.ownerId ? avatarOf(hit.ownerId) : undefined;
                        return (
                            <li key={hit.id}>
                                <ListRow
                                    onClick={() => onPick(hit)}
                                    disabled={!hit.parentId && hit.chatNo <= 0}
                                    className="py-2.5"
                                    leading={
                                        avatar ? (
                                            <ImageAvatar src={avatar} alt="" size={36} />
                                        ) : (
                                            <DefaultAvatar size={36} />
                                        )
                                    }
                                    title={
                                        <>
                                            <span className="truncate">
                                                {hit.ownerId ? nameOf(hit.ownerId) : t('search.unknownSender')}
                                            </span>
                                            {hit.parentId && (
                                                <span className="shrink-0 rounded-full bg-action-soft px-1.5 py-0.5 text-[11px] font-medium leading-none text-label">
                                                    {t('search.threadReply')}
                                                </span>
                                            )}
                                        </>
                                    }
                                    subtitle={<HighlightText text={hit.content} query={query.trim()} />}
                                    trailing={
                                        <span className="text-[11px] text-description">{stamp(hit.createdAt)}</span>
                                    }
                                />
                            </li>
                        );
                    })}
                </ul>
            </div>
        </BottomSheet>
    );
};
