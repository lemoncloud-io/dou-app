import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import type { DomainCloud, DomainListResult } from '@chatic/data-model';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

type CloudCatalog = DomainListResult<DomainCloud> & { readStartedAt?: number };

const CATALOG_PARAMS = { limit: -1 };

const GUEST_CATALOG: DomainListResult<DomainCloud> = { list: [], meta: { total: 0, source: 'local' } };

export const createCloudSessionCatalogHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundCloudSessionCatalog = () => {
        const { data, session } = groupsOf();
        const { isAuthenticated } = session.useSessionAuth();
        const { cloud } = data.useRuntimeRepositories();
        const globalSession = session.useGlobalSession();
        const isGuest = useMemo(() => {
            const account = session.getRelaySessionUser() as { userRole?: string } | null;
            return !account || account.userRole === 'guest';
        }, [session, globalSession]);
        const listKey = data.cloudsKeys.list(CATALOG_PARAMS);

        const {
            data: catalog,
            dataUpdatedAt,
            errorUpdatedAt,
            isError: isFetchError,
            isFetching,
            isPending,
            refetch,
        } = useQuery({
            queryKey: isGuest ? [...listKey, 'guest'] : listKey,
            queryFn: async (): Promise<CloudCatalog> => {
                if (isGuest) return GUEST_CATALOG;
                const readStartedAt = Date.now();
                return { ...(await cloud.fetchCloudCatalog(CATALOG_PARAMS)), readStartedAt };
            },
            enabled: isAuthenticated,
            refetchOnWindowFocus: false,
            staleTime: 0,
            refetchOnMount: 'always',
        });

        return {
            clouds: catalog?.list ?? [],
            hasCloudCatalog: catalog !== undefined,
            cloudsReadAt: catalog?.readStartedAt ?? 0,
            isCloudsError: !isFetching && !isPending && isFetchError,
            isLastReadFailed: errorUpdatedAt > dataUpdatedAt,
            isFetchingClouds: isFetching,
            isPendingClouds: isPending,
            refetchClouds: refetch,
        };
    };
    return useBoundCloudSessionCatalog;
};

export const useCloudSessionCatalog = createCloudSessionCatalogHook(liveRuntimeGroups);
