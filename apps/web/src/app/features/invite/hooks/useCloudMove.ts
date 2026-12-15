import { useMemo } from 'react';

import { runtime, type DomainCloud } from '@chatic/runtime-react';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGuestCloudSaveEnabled, useSignedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

export interface MovableClouds {
    clouds: DomainCloud[];
    ready: boolean;
}

export const useMovableClouds = (): MovableClouds => {
    const enabled = useGuestCloudSaveEnabled();
    const paired = runtime.session.useIsPairedSession();
    const accountId = useSignedInAccountId();
    const { invitedClouds, hasReadInvitedClouds } = useInvitedClouds();

    const clouds = useMemo(
        () =>
            enabled && !paired && !accountId ? invitedClouds.filter(cloud => !!cloud.id && !cloud.linkedAccount) : [],
        [enabled, paired, accountId, invitedClouds]
    );
    return { clouds, ready: hasReadInvitedClouds };
};

export const pickCloudToMove = <T extends { id?: string; cid?: string }>(
    clouds: readonly T[],
    selectedCloudId: string | null | undefined,
    joinedAt: Readonly<Record<string, { at: number }>>
): T | null => {
    if (clouds.length === 0) return null;
    const selected = clouds.find(cloud => cloud.id === selectedCloudId || cloud.cid === selectedCloudId);
    if (selected) return selected;
    const latest = [...clouds].sort((a, b) => (joinedAt[b.id ?? '']?.at ?? 0) - (joinedAt[a.id ?? '']?.at ?? 0));
    return latest[0];
};

export interface HomeCloudMoveCardState {
    cloud: DomainCloud | null;
    ready: boolean;
}

export const useHomeCloudMoveCard = (): HomeCloudMoveCardState => {
    const { clouds, ready } = useMovableClouds();
    const dismissed = useGuestCloudStore(state => state.homeCardDismissed);
    const joins = useGuestCloudStore(state => state.joins);
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const cloud = useMemo(
        () => (dismissed ? null : pickCloudToMove(clouds, selectedCloudId, joins)),
        [dismissed, clouds, selectedCloudId, joins]
    );
    return { cloud, ready };
};
