import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
    LIST_PROFILE_SYNC_INTERVAL_MS,
    useChannelProfiles,
    useInviteCandidates,
    useUserRecords,
} from '../../channels/hooks';
import { resolveUserName } from '../../channels/utils/displayName';

const UNSAVED_ROOM_ID = 'unsaved-room';
const NO_PROFILE_TARGETS: string[] = [];

export interface NewRoomFriend {
    id: string;
    name: string;
    avatarSrc?: string;
}

export const useNewRoomFriends = (placeId: string | null): { friends: NewRoomFriend[]; isLoading: boolean } => {
    const { t } = useTranslation();
    const { candidateIds, memberById, fromPlaceList, isLoading } = useInviteCandidates(
        placeId ? UNSAVED_ROOM_ID : null,
        placeId
    );
    const { profileMap } = useChannelProfiles(
        placeId,
        fromPlaceList ? NO_PROFILE_TARGETS : candidateIds,
        LIST_PROFILE_SYNC_INTERVAL_MS
    );
    const userRecords = useUserRecords(candidateIds);

    const friends = useMemo(() => {
        const sources = {
            profileMap,
            memberById: new Map([...memberById, ...userRecords]),
            unknownLabel: t('chat.unknownUser'),
            meLabel: t('chat.me'),
        };
        return candidateIds.map(id => ({
            id,
            name: resolveUserName(id, sources),
            avatarSrc: profileMap.get(id)?.thumbnail || memberById.get(id)?.thumbnail || undefined,
        }));
    }, [candidateIds, memberById, userRecords, profileMap, t]);

    return { friends, isLoading };
};
