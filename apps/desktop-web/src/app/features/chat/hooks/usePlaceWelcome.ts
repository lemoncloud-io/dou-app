import { useCallback } from 'react';

import type { DomainChannel } from '@chatic/runtime-react';
import { hasAvatar, runtime } from '@chatic/runtime-react';

import { isChannelOwner } from '../../channels';
import { isDmChannel, isSelfChannel, useSiteProfilesStore, useWelcomeStore, welcomeKey } from '../../../shared';
import { isDmBucket, shouldShowWelcome, type WelcomeSignals } from '../utils';

export const usePlaceWelcome = ({
    channels,
    placeId,
    isLoading,
    isDefaultMode,
}: {
    channels: readonly DomainChannel[];
    placeId: string | undefined;
    isLoading: boolean;
    isDefaultMode: boolean;
}) => {
    const myUid = runtime.session.useSessionIdentity().userId ?? '';
    const key = welcomeKey(myUid, placeId ?? '');
    const dismissed = useWelcomeStore(s => !!s.dismissed[key]);
    const invited = useWelcomeStore(s => !!s.invited[key]);
    const hasProfile = useSiteProfilesStore(s => {
        const mine = myUid ? s.profiles[myUid] : undefined;
        return !!mine?.nick?.trim() || hasAvatar(mine?.avatar);
    });

    const signals: WelcomeSignals = {
        ownsChannel: channels.some(channel => !isDmBucket(channel) && isChannelOwner(channel, myUid)),
        invited,
        hasDm: channels.some(channel => isDmChannel(channel) && !isSelfChannel(channel)),
        hasProfile,
    };
    const show = shouldShowWelcome({
        isDefaultMode,
        hasPlace: !!placeId && !!myUid,
        isLoading,
        channels,
        dismissed,
    });
    const later = useCallback(() => useWelcomeStore.getState().dismiss(key), [key]);

    return { show, signals, later };
};
