import type { AppPermissionType, DevicePermissionStatus, PermissionStatus } from '@chatic/bridge-messages';

export type { AppPermissionType };

export type RequestedPermissionStatus = Exclude<PermissionStatus, 'UNAVAILABLE'>;

export type DevicePermissionType = Exclude<AppPermissionType, 'NOTIFICATIONS'>;

export interface IPermissionService {
    check(type: AppPermissionType): Promise<boolean>;
    status(type: DevicePermissionType): Promise<PermissionStatus>;
    read(type: AppPermissionType): Promise<DevicePermissionStatus>;
    request(type: AppPermissionType): Promise<RequestedPermissionStatus>;
    onGranted(listener: (type: AppPermissionType) => void): () => void;
}
