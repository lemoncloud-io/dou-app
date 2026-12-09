import { useQuery } from '@tanstack/react-query';

import { runtime } from '@chatic/runtime-react';

import { cloudUsageKeys } from '../../../hooks/queryKeys';
import type { CloudUsageView, UsagePeriod } from '../lib/cloudUsage';
import { fetchCloudUsageDemo, isCloudUsageDemo } from '../lib/cloudUsageDemo';

const usageParams = (period: UsagePeriod): Record<string, unknown> => ({
    from: period.from,
    to: period.to,
    grain: period.grain ?? 'day',
    ...(period.from === period.to && period.grain !== 'month' ? { hours: 1 } : {}),
});

export const useCloudUsage = (cloudId: string | undefined, period: UsagePeriod) => {
    const { cloud } = runtime.data.useRuntimeRepositories();
    return useQuery({
        queryKey: cloudUsageKeys.list({ cloudId, from: period.from, to: period.to, grain: period.grain ?? 'day' }),
        queryFn: () =>
            isCloudUsageDemo()
                ? fetchCloudUsageDemo(cloudId as string, period)
                : cloud.fetchCloudUsage<CloudUsageView>(cloudId as string, usageParams(period)),
        enabled: !!cloudId,
        staleTime: 0,
        refetchOnWindowFocus: false,
        retry: false,
    });
};
