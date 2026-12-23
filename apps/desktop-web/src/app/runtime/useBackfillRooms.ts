import { useEffect, useMemo, useState } from 'react';

import {
    ACCOUNT_CHANNEL_SID,
    isInPlaceList,
    isRelayCloud,
    RELAY_CLOUD_ID,
    runtime,
    type DomainChannel,
} from '@chatic/runtime-react';

interface CloudRooms {
    scope: string;
    list: DomainChannel[];
}

const NO_ROOMS: DomainChannel[] = [];

export const useBackfillRooms = (): DomainChannel[] => {
    const { channel: channelRepository } = runtime.data.useRuntimeRepositories();
    const { selectedCloudId, selectedSiteId } = runtime.session.useSessionSelection();
    const { userId } = runtime.session.useSessionIdentity();
    const scope = `${selectedCloudId ?? ''}|${userId ?? ''}`;
    const [rooms, setRooms] = useState<CloudRooms>({ scope, list: NO_ROOMS });

    // ratchet-allow useEffect -- follows the cached room list for as long as the cloud is selected
    useEffect(
        () => channelRepository.observeList({ sid: '' }, result => setRooms({ scope, list: result?.list ?? NO_ROOMS })),
        [channelRepository, scope]
    );

    return useMemo(() => {
        if (rooms.scope !== scope) return NO_ROOMS;
        if (!selectedSiteId) return isRelayCloud(selectedCloudId ?? RELAY_CLOUD_ID) ? rooms.list : NO_ROOMS;
        return rooms.list.filter(
            room => room.sid === ACCOUNT_CHANNEL_SID || room.stereo === 'self' || isInPlaceList(room, selectedSiteId)
        );
    }, [rooms, scope, selectedCloudId, selectedSiteId]);
};
