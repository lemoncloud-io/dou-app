import type { DataContext } from '@chatic/data-model';

import { getGlobalSessionContext } from '../store';
import { isRelayCloud, RELAY_CLOUD_ID } from '@chatic/data-model';

export const deriveSelectedContext = (): DataContext => {
    const { cloud, identity } = getGlobalSessionContext();

    const selectedCloudId = cloud?.cloudId ?? undefined;

    return {
        cid: selectedCloudId && !isRelayCloud(selectedCloudId) ? selectedCloudId : RELAY_CLOUD_ID,
        uid: identity.userId ?? undefined,
    };
};
