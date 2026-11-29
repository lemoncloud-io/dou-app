import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { logger } from '@chatic/bridges';

import { usePendingOpenStore } from '../stores';
import { toastFailure } from '../utils';

type Repositories = ReturnType<typeof runtime.data.useRuntimeRepositories>;

const syncCloudChannels = async (
    channelRepository: Repositories['channel'],
    syncMeta: Repositories['syncMeta'],
    cloudId: string
): Promise<void> => {
    const kind = `channel-sync:${cloudId}`;
    try {
        const { syncedAt } = await channelRepository.syncChannels(await syncMeta.getSyncedAt(kind));
        await syncMeta.setSyncedAt(kind, syncedAt);
    } catch (error) {
        logger.warn('CHANNEL', '[useStartDm] channel sync after start failed', { error });
    }
};

export const useStartDm = () => {
    const { t } = useTranslation();
    const { channel: channelRepository, syncMeta } = runtime.data.useRuntimeRepositories();

    return runtime.data.useStartDm({
        onOpen: ({ kind, room, cloudId }) => {
            usePendingOpenStore
                .getState()
                .request({ placeId: kind === 'dm' ? room.sid || '' : '', channelId: room.id });
            if (!room.sid && cloudId) void syncCloudChannels(channelRepository, syncMeta, cloudId);
        },
        onError: error => toastFailure(t('dm.start.failed'), error),
    });
};
