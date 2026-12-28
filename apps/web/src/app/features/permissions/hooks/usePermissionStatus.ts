import { useEffect } from 'react';

import { runtime } from '@chatic/runtime-react';

import { isTurnedOff, type KnownPermissionStatus, type PermissionKind } from '../lib/permissionDecision';
import { readPermission } from '../lib/permissionGate';
import { readRefused, REFUSED_KEY } from '../lib/permissionMemory';
import { usePermissionStore } from '../stores/usePermissionStore';

export interface PermissionStatusView {
    status: KnownPermissionStatus | null | undefined;
    isOff: boolean;
}

export const usePermissionStatus = (kind: PermissionKind, isWatched = true): PermissionStatusView => {
    const status = usePermissionStore(state => state.statuses[kind]);
    const refused = readRefused(runtime.settings.useConfigValue(REFUSED_KEY));

    // ratchet-allow useEffect -- asks the app for the permission's state when a screen starts drawing it
    useEffect(() => {
        if (isWatched && runtime.appShell.permissions) void readPermission(kind);
    }, [kind, isWatched]);

    return { status, isOff: isTurnedOff(status, refused[kind] === true) };
};
