import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useQueryClient, type Query } from '@tanstack/react-query';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

const lastReadFailed = (query: Query): boolean => query.state.errorUpdatedAt > query.state.dataUpdatedAt;

export const createCloudCatalogRelayResyncHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundCloudCatalogRelayResync = (): void => {
        const { data, session, connection } = groupsOf();
        const queryClient = useQueryClient();
        const { isAuthenticated } = session.useSessionAuth();
        const isRelayVerified = connection.useSlotVerified(connection.RELAY_SLOT);
        const catalogKey = data.cloudsKeys.all;
        const subscribe = useCallback(
            (listener: () => void) => queryClient.getQueryCache().subscribe(listener),
            [queryClient]
        );
        const hasFailedRead = useSyncExternalStore(subscribe, () =>
            queryClient.getQueryCache().findAll({ queryKey: catalogKey, type: 'active' }).some(lastReadFailed)
        );

        // ratchet-allow useEffect -- re-reads a failed catalog on the relay socket's verify edge
        useEffect(() => {
            if (!isAuthenticated || !isRelayVerified || !hasFailedRead) return;
            void queryClient.refetchQueries(
                { queryKey: catalogKey, type: 'active', predicate: lastReadFailed },
                { cancelRefetch: false }
            );
        }, [isAuthenticated, isRelayVerified, hasFailedRead, queryClient, catalogKey]);
    };
    return useBoundCloudCatalogRelayResync;
};

export const useCloudCatalogRelayResync = createCloudCatalogRelayResyncHook(liveRuntimeGroups);
