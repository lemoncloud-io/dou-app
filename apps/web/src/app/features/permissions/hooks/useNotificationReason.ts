import { useEffect } from 'react';

import { useShellSupports } from '../../../bridge/shellCapabilities';
import { stepBefore } from '../lib/permissionDecision';
import { readPermission, showPermissionGuide } from '../lib/permissionGate';
import { wasRefused } from '../lib/permissionMemory';
import { usePermissionStore } from '../stores/usePermissionStore';

let wasShown = false;

export const resetNotificationReason = (): void => {
    wasShown = false;
};

export const useNotificationReason = (isReady: boolean): void => {
    const canRead = useShellSupports('GetPermissionStatus');
    // ratchet-allow useEffect -- asks the app for the permission's state once home is ready
    useEffect(() => {
        if (!isReady || !canRead || wasShown) return undefined;
        let isCurrent = true;
        void readPermission('NOTIFICATIONS').then(status => {
            if (!isCurrent || wasShown || usePermissionStore.getState().isGuideOpen) return;
            wasShown = true;
            if (stepBefore(status, wasRefused('NOTIFICATIONS')) === 'prompt') {
                showPermissionGuide('NOTIFICATIONS', 'reason');
            }
        });
        return () => {
            isCurrent = false;
        };
    }, [isReady, canRead]);
};
