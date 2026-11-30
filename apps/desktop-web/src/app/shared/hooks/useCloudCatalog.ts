import { useMemo } from 'react';

import { runtime } from '@chatic/runtime-react';

export const useCloudSessionCatalog = () => {
    const catalog = runtime.data.useCloudSessionCatalog();
    return { ...catalog, isCloudsError: catalog.isLastReadFailed };
};

export const useOwnedCloudIds = (): Set<string> => {
    const { clouds } = useCloudSessionCatalog();
    const key = clouds
        .map(c => c.id)
        .sort()
        .join('\n');
    return useMemo(() => new Set(key ? key.split('\n') : []), [key]);
};
