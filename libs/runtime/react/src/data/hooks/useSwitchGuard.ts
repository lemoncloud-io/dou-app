import { useCallback, useMemo } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import * as session from '@chatic/runtime/api/session';

export interface LiveSelection {
    cloudId: string | null;
    placeId: string | null;
}

export interface SwitchGuard {
    switchesSettled(): Promise<void>;
    liveSelection(): LiveSelection;
}

export type SwitchGuardSession = Pick<
    typeof session,
    'getGlobalSessionContext' | 'SWITCH_CLOUD_MUTATION_KEY' | 'SWITCH_SITE_MUTATION_KEY'
>;

export const createSwitchGuardHook = (sessionOf: () => SwitchGuardSession) => {
    const runningSwitches = (queryClient: QueryClient): number => {
        const { SWITCH_SITE_MUTATION_KEY, SWITCH_CLOUD_MUTATION_KEY } = sessionOf();
        return (
            queryClient.isMutating({ mutationKey: SWITCH_SITE_MUTATION_KEY }) +
            queryClient.isMutating({ mutationKey: SWITCH_CLOUD_MUTATION_KEY })
        );
    };

    const waitForSwitches = (queryClient: QueryClient): Promise<void> =>
        new Promise(resolve => {
            if (runningSwitches(queryClient) === 0) {
                resolve();
                return;
            }
            const unsubscribe = queryClient.getMutationCache().subscribe(() => {
                if (runningSwitches(queryClient) > 0) return;
                unsubscribe();
                resolve();
            });
        });

    const liveSelection = (): LiveSelection => {
        const { cloud } = sessionOf().getGlobalSessionContext();
        return { cloudId: cloud.cloudId, placeId: cloud.siteId };
    };

    return (): SwitchGuard => {
        const queryClient = useQueryClient();
        const switchesSettled = useCallback(() => waitForSwitches(queryClient), [queryClient]);
        return useMemo(() => ({ switchesSettled, liveSelection }), [switchesSettled]);
    };
};

export const useSwitchGuard = createSwitchGuardHook(() => session);
