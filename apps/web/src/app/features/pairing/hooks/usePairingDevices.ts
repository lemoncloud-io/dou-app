import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { approvedPairingsQuery, deviceListQuery, devicesKeys, pairingsKeys } from '@chatic/feature-pairing';
import { runtime } from '@chatic/runtime-react';

export const useMyDevices = () => {
    const { user } = runtime.data.useRuntimeRepositories();
    const { selectedCloudId } = runtime.session.useSessionSelection();
    return useQuery(deviceListQuery(() => user.listDevices(), selectedCloudId));
};

export const useUnlinkDevice = () => {
    const { user } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (deviceId: string) => user.unlinkDevice(deviceId),
        onSettled: () => queryClient.invalidateQueries({ queryKey: devicesKeys.all }),
    });
};

export const useApprovedPairings = (enabled: boolean) => {
    const { pairing } = runtime.data.useRuntimeRepositories();
    return useQuery({ ...approvedPairingsQuery(() => pairing.listPairings()), enabled });
};

export const useRevokePairing = () => {
    const { pairing } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (pairingId: string) => pairing.revokePairing(pairingId),
        onSettled: () => queryClient.invalidateQueries({ queryKey: pairingsKeys.all }),
    });
};
