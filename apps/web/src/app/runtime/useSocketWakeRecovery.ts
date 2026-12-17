import { runtime } from '@chatic/runtime-react';

import { useAppForeground } from '../bridge';

const WEB_WAKE_POLICY: runtime.connection.SocketWakeRecoveryOptions = {
    signals: 'online',
    mode: 'resume',
    refreshBackgroundClouds: true,
};

export const useSocketWakeRecovery = (): void => {
    const wake = runtime.connection.useSocketWakeRecovery(WEB_WAKE_POLICY);
    useAppForeground(wake);
};
