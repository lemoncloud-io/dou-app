import { useCallback } from 'react';

import { useJoinedCloudList } from './useCloudAccess';
import { useCloudName } from './useCloudName';
import { useInvitedClouds } from './useInvitedClouds';

export const usePairingCloudName = (): ((cloudId?: string) => string) => {
    const cloudName = useCloudName();
    const joined = useJoinedCloudList();
    const { invitedClouds } = useInvitedClouds();
    return useCallback(
        (cloudId?: string) => {
            const known = [...(joined.data ?? []), ...invitedClouds].find(cloud => cloud.id === cloudId)?.name;
            return known || cloudName(cloudId);
        },
        [cloudName, invitedClouds, joined.data]
    );
};
