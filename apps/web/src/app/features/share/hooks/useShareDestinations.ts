import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { recordAvatar, runtime, RELAY_CLOUD_ID, type AvatarRef, type DomainChannel } from '@chatic/runtime-react';

import { useActiveCloudData, useActiveCloudPlaces, useHomeChannels, useMyProfile } from '../../../hooks';
import { useCloudSelfChannels, useDmPeers } from '../../channels/hooks';
import { channelKindOf, isInCloudSelfSection, resolveChannelAvatar, resolveChannelTitle } from '../../channels/lib';
import { isSomeoneElsesSelfChat } from '../../channels/utils/membership';

export interface ShareDestination {
    id: string;
    cid: string;
    kind: 'self' | 'dm' | 'group';
    title: string;
    avatar?: AvatarRef;
    channel: DomainChannel;
}

const KIND_ORDER: Record<ShareDestination['kind'], number> = { self: 0, dm: 1, group: 2 };

export const useShareDestinations = (
    fallbackPlaceId?: string | null
): { destinations: ShareDestination[]; isLoading: boolean } => {
    const { t } = useTranslation();
    const { selectedCloudId, selectedSiteId: sessionSiteId } = runtime.session.useSessionSelection();
    const { places } = useActiveCloudPlaces();
    const selectedSiteId = sessionSiteId || fallbackPlaceId || places[0]?.id || null;
    const uid = runtime.session.useUidInCloud(selectedCloudId ?? RELAY_CLOUD_ID);
    const { channels: placeChannels, isLoading } = useHomeChannels(selectedSiteId);
    const { channels: selfChannels } = useCloudSelfChannels();
    const { myJoins } = useActiveCloudData();
    const { profile: myProfile } = useMyProfile();

    const rooms = useMemo(
        () =>
            [...selfChannels, ...placeChannels.filter(channel => !isInCloudSelfSection(channel))].filter(
                channel => !isSomeoneElsesSelfChat(channel, uid)
            ),
        [selfChannels, placeChannels, uid]
    );
    const peers = useDmPeers(selectedSiteId, rooms, uid);

    const destinations = useMemo(() => {
        const rows = rooms.map((channel): ShareDestination => {
            const peer = peers.get(channel.id);
            const kind = channelKindOf(channel.stereo);
            return {
                id: channel.id,
                cid: channel.cid || selectedCloudId || RELAY_CLOUD_ID,
                kind: kind === 'self' || kind === 'dm' ? kind : 'group',
                title: resolveChannelTitle({
                    channel,
                    uid: uid ?? undefined,
                    joinNick: myJoins.get(channel.id)?.nick,
                    myNick: myProfile?.nick,
                    peerNick: peer?.profileNick,
                    peerCloudName: peer?.cloudName,
                    selfLabel: t('channelList.selfChannel'),
                    unnamedLabel: t('channelList.unnamedChannel'),
                    dmUnnamedLabel: t('chat.dm.unnamedPeer'),
                }),
                avatar: resolveChannelAvatar({
                    channel,
                    myAvatar: recordAvatar(myProfile),
                    peerAvatar: peer?.avatar,
                }).avatar,
                channel,
            };
        });
        return rows.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    }, [rooms, peers, myJoins, myProfile, selectedCloudId, uid, t]);

    return { destinations, isLoading };
};

export const matchDestinations = (destinations: ShareDestination[], query: string): ShareDestination[] => {
    const needle = query.trim().toLowerCase();
    return needle ? destinations.filter(destination => destination.title.toLowerCase().includes(needle)) : destinations;
};
