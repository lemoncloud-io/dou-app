import type { PermissionKind } from './permissionDecision';

const COPY_KEY: Record<PermissionKind, string> = {
    NOTIFICATIONS: 'notifications',
    CAMERA: 'camera',
    MICROPHONE: 'microphone',
    PHOTO_LIBRARY: 'photos',
    CONTACTS: 'contacts',
};

export type PermissionCopy = 'name' | 'use' | 'offTitle' | 'reason' | 'headline' | 'granted';

export const permissionCopyKey = (kind: PermissionKind, copy: PermissionCopy): string =>
    `permissions.${COPY_KEY[kind]}.${copy}`;
