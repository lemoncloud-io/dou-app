import { useGlobalSession } from './useGlobalSession';
import { RELAY_CLOUD_ID } from '@chatic/data-model';

export const useSessionSelection = () => {
    const { cloud, activeServer } = useGlobalSession();

    return {
        selectedCloudId: cloud.cloudId ?? RELAY_CLOUD_ID,
        selectedSiteId: activeServer.siteId ?? null,
    };
};
