import { useQuery } from '@tanstack/react-query';

import { runtime } from '@chatic/runtime-react';

import { cloudUsageKeys } from '../../../hooks/queryKeys';
import type { CloudUsageView, UsagePeriod } from '../lib/cloudUsage';

const usageParams = (period: UsagePeriod): Record<string, unknown> => ({
    from: period.from,
    to: period.to,
    grain: period.grain ?? 'day',
    ...(period.from === period.to && period.grain !== 'month' ? { hours: 1 } : {}),
});

export const useCloudUsage = (cloudId: string | undefined, period: UsagePeriod) => {
    const { cloud } = runtime.data.useRuntimeRepositories();
    const params = usageParams(period);
    return useQuery({
        queryKey: cloudUsageKeys.list({ cloudId, ...params }),
        queryFn: () => cloud.fetchCloudUsage<CloudUsageView>(cloudId as string, params),
        enabled: !!cloudId,
        staleTime: 0,
        refetchOnWindowFocus: false,
        retry: false,
    });
};
