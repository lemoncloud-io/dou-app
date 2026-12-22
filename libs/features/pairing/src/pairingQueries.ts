import { createQueryKeys } from '@chatic/format';

export const devicesKeys = createQueryKeys('devices');

export const pairingsKeys = createQueryKeys('pairings');

export const deviceListQuery = <T>(listDevices: () => Promise<T>, cloudId: string | null) => ({
    queryKey: devicesKeys.list({ cloudId }),
    queryFn: listDevices,
    staleTime: 0,
    retry: false as const,
});

export const approvedPairingsQuery = <T>(listPairings: () => Promise<T>) => ({
    queryKey: pairingsKeys.lists(),
    queryFn: listPairings,
    staleTime: 0,
});
