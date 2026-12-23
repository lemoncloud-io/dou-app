import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { createChannelWebhooks } from '@chatic/feature-channels';
import { runtime } from '@chatic/runtime-react';

import { isRuntimeNotAvailable } from '../utils/runtimeNotAvailable';

export const useChannelWebhooks = (channelId: string | null) => {
    const { webhook: webhookRepository } = runtime.data.useRuntimeRepositories();
    const { isVerified } = runtime.connection.useRuntimeSocketState();
    const latest = useRef(webhookRepository);
    latest.current = webhookRepository;
    const [webhooks] = useState(() =>
        createChannelWebhooks({ repository: () => latest.current, isUnavailable: isRuntimeNotAvailable })
    );
    const snapshot = useSyncExternalStore(webhooks.subscribe, webhooks.getState);

    useEffect(() => webhooks.watch({ channelId, isVerified }), [webhooks, webhookRepository, channelId, isVerified]);

    return {
        ...snapshot,
        retry: webhooks.retry,
        issue: webhooks.issue,
        setPaused: webhooks.setPaused,
        setExpiresAt: webhooks.setExpiresAt,
        remove: webhooks.remove,
    };
};
