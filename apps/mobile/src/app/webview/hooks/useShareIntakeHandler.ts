import { useMemo } from 'react';
import DeviceInfo from 'react-native-device-info';

import { readShareCredential } from '@chatic/runtime-mobile';
import { ShareIntakeBridge } from '../../bridge';
import { useServices } from '../../hooks/useServices';
import { getUserAgent } from '../../utils/device';
import { createShareDestinationsHandler, type ReadShareCredential } from './shareDestinationsHandler';
import { createShareIntakeHandlers } from './shareIntakeHandlers';

const readCredential: ReadShareCredential = async ({ cid, siteId }) =>
    readShareCredential(cid, siteId, { userAgent: await getUserAgent(), deviceId: DeviceInfo.getUniqueIdSync() });

export const useShareIntakeHandler = () => {
    const { logService: logger } = useServices();
    return useMemo(
        () => ({
            isAvailable: ShareIntakeBridge.isAvailable,
            canSaveDestinations: ShareIntakeBridge.canSaveDestinations,
            ...createShareIntakeHandlers(ShareIntakeBridge, logger),
            ...createShareDestinationsHandler(ShareIntakeBridge, logger, readCredential),
        }),
        [logger]
    );
};
