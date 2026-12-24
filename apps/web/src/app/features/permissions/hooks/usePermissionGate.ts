import { useMemo } from 'react';

import type { PermissionKind } from '../lib/permissionDecision';
import {
    mayReadSilently,
    noteRefusal,
    reportRefusal,
    startWithPermission,
    type PermissionStartOptions,
} from '../lib/permissionGate';
import { usePermissionStatus, type PermissionStatusView } from './usePermissionStatus';

export interface PermissionGate extends PermissionStatusView {
    start: (options?: PermissionStartOptions) => Promise<void>;
    refused: (options?: PermissionStartOptions) => Promise<boolean>;
    noteRefusal: () => Promise<void>;
    mayReadSilently: () => Promise<boolean>;
}

export const usePermissionGate = (kind: PermissionKind, isWatched = true): PermissionGate => {
    const { status, isOff } = usePermissionStatus(kind, isWatched);
    const actions = useMemo(
        () => ({
            start: (options?: PermissionStartOptions) => startWithPermission(kind, options),
            refused: (options?: PermissionStartOptions) => reportRefusal(kind, options),
            noteRefusal: () => noteRefusal(kind),
            mayReadSilently: () => mayReadSilently(kind),
        }),
        [kind]
    );
    return useMemo(() => ({ status, isOff, ...actions }), [status, isOff, actions]);
};
