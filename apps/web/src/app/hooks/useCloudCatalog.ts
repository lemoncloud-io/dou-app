import { useQuery } from '@tanstack/react-query';

import { runtime, type DomainCloud, type DomainListResult } from '@chatic/runtime-react';

import { useIsAccountGuest } from './useMyUser';

type Params = Record<string, unknown>;

const GUEST_CATALOG: DomainListResult<DomainCloud> = { list: [], meta: { total: 0, source: 'local' } };

export const useClouds = (params: Params = {}) => {
    const { isAuthenticated } = runtime.session.useSessionAuth();
    const isGuest = useIsAccountGuest();
    const { cloud } = runtime.data.useRuntimeRepositories();
    const listKey = runtime.data.cloudsKeys.list(params);

    return useQuery({
        queryKey: isGuest ? [...listKey, 'guest'] : listKey,
        queryFn: isGuest ? () => Promise.resolve(GUEST_CATALOG) : () => cloud.fetchCloudCatalog(params),
        enabled: isAuthenticated,
        refetchOnWindowFocus: false,
        staleTime: 0,
        refetchOnMount: 'always',
    });
};

export const useCloudSessionCatalog = () => runtime.data.useCloudSessionCatalog();
