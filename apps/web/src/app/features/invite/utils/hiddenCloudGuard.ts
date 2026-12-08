import { runtime } from '@chatic/runtime-react';

import { signedInAccountId } from '../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

type CloudCacheReader = { cacheRead: (id: string) => Promise<{ id?: string; linkedAccount?: unknown } | null> };

export const guardHiddenCloud = async (cloudId: string, path: string, cloud: CloudCacheReader): Promise<boolean> => {
    if (runtime.settings.get<boolean>('feature.auth.guestCloudSave') !== true) return true;
    const record = await cloud.cacheRead(cloudId).catch(() => null);
    const access = runtime.session.hiddenCloudAccess(
        record ? { id: cloudId, linkedAccount: record.linkedAccount as runtime.session.CloudLinkedAccount } : null,
        signedInAccountId()
    );
    if (access === 'open') return true;
    useGuestCloudStore.getState().setHiddenPrompt({ cloudId, path, access });
    return false;
};
