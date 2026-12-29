import { useCallback } from 'react';

import { runtime } from '@chatic/runtime-react';

import { useJoinedCloudList } from './useCloudAccess';
import { useKnownCloudName } from './useCloudName';
import { useInvitedClouds } from './useInvitedClouds';

export const useKnownPairingCloudName = (): ((cloudId?: string) => string) => {
    const cloudName = useKnownCloudName();
    const joined = useJoinedCloudList();
    const { invitedClouds } = useInvitedClouds();
    const pairedNames = runtime.session.usePairedCloudNames();
    return useCallback(
        (cloudId?: string) => {
            if (!cloudId) return '';
            const listed = [...(joined.data ?? []), ...invitedClouds].find(cloud => cloud.id === cloudId)?.name;
            return listed || cloudName(cloudId) || pairedNames[cloudId] || '';
        },
        [cloudName, invitedClouds, joined.data, pairedNames]
    );
};

export const usePairingCloudName = (): ((cloudId?: string) => string) => {
    const known = useKnownPairingCloudName();
    return useCallback((cloudId?: string) => known(cloudId) || (cloudId ?? ''), [known]);
};
