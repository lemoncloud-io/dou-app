import type { DevicePermissions } from '@chatic/runtime-react';

export type DevicePermissionKind = Parameters<DevicePermissions['status']>[0];

type Listener = (kind: DevicePermissionKind) => void;

const listeners = new Set<Listener>();

export const permissionGrants = {
    announce(kind: DevicePermissionKind): void {
        listeners.forEach(listener => listener(kind));
    },
    subscribe(listener: Listener): () => void {
        listeners.add(listener);
        return () => void listeners.delete(listener);
    },
};
