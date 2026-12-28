import { useCallback } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { runtime, type DomainCloud } from '@chatic/runtime-react';
import { useCustomMutation } from '@chatic/runtime-react/react-utils';

import { subscriptionKeys } from '../../../hooks/queryKeys';
import { useClouds } from '../../../hooks/useCloudCatalog';
import { useMembershipInfo } from '../../../hooks/useMembership';
import { IS_DEV } from '../consts';

import type { CloudBody, CloudView } from '@lemoncloud/chatic-backend-api';

const useMakeCloud = () => {
    const { cloud } = runtime.data.useRuntimeRepositories();

    return useCustomMutation<DomainCloud, string, { body: CloudBody; dryRun?: boolean }>(({ body, dryRun }) =>
        cloud.makeCloud(body, { dryRun })
    );
};

export const useAddCloud = (): (() => Promise<DomainCloud>) => {
    const makeCloud = useMakeCloud();
    const queryClient = useQueryClient();
    const { data: membership } = useMembershipInfo();

    return useCallback(async () => {
        const created = await makeCloud.mutateAsync({
            body: {
                ...(membership?.receiptId && { subscriptionId: membership.receiptId }),
            },
            ...(IS_DEV && { dryRun: true }),
        });
        await queryClient.invalidateQueries({ queryKey: runtime.data.cloudsKeys.all });
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
        return created;
    }, [makeCloud, membership?.receiptId, queryClient]);
};

const SETUP_RECHECK_MS = 5_000;

export const useCloudSetupRecheck = (enabled: boolean): void => {
    const queryClient = useQueryClient();

    useQuery({
        queryKey: [...runtime.data.cloudsKeys.all, 'setup-recheck'],
        enabled,
        refetchInterval: enabled ? SETUP_RECHECK_MS : false,
        gcTime: 0,
        queryFn: async () => {
            await queryClient.invalidateQueries({ queryKey: runtime.data.cloudsKeys.lists() });
            return Date.now();
        },
    });
};

export interface NewCloudSetup {
    cloud: CloudView | undefined;
    retry: () => Promise<DomainCloud>;
}

export const useNewCloudSetup = (cloudId: string | undefined): NewCloudSetup => {
    const { cloud } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();
    const { data } = useClouds({ limit: -1 });

    const retry = useCallback(async () => {
        if (!cloudId) throw new Error('no cloud to set up again');
        try {
            return await cloud.retryCloudSetup(cloudId);
        } finally {
            await queryClient.invalidateQueries({ queryKey: runtime.data.cloudsKeys.lists() });
        }
    }, [cloud, cloudId, queryClient]);

    return { cloud: cloudId ? data?.list?.find(row => row.id === cloudId) : undefined, retry };
};

export const useRefreshCloudQuota = (): (() => void) => {
    const queryClient = useQueryClient();

    return useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: runtime.data.cloudsKeys.all });
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
    }, [queryClient]);
};
