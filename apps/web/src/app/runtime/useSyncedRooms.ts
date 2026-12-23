import { useMemo } from 'react';

import { runtime, type DomainChannel } from '@chatic/runtime-react';

import { useCloudSelfChannels } from '../features/channels/hooks';
import { isSomeoneElsesSelfChat } from '../features/channels/utils/membership';
import { useSelectedCloudId } from '../hooks/useCloudScope';
import { useHomeChannels } from '../hooks/useHomeChannels';

export const useSyncedRooms = (): DomainChannel[] => {
    const { selectedSiteId } = runtime.session.useSessionSelection();
    const uid = runtime.session.useUidInCloud(useSelectedCloudId());
    const { channels: placeChannels } = useHomeChannels(selectedSiteId);
    const { channels: selfChannels } = useCloudSelfChannels();
    return useMemo(() => {
        const placeIds = new Set(placeChannels.map(channel => channel.id));
        return [...placeChannels, ...selfChannels.filter(channel => !placeIds.has(channel.id))].filter(
            channel => !isSomeoneElsesSelfChat(channel, uid)
        );
    }, [placeChannels, selfChannels, uid]);
};
