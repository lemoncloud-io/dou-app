import type { DevicePermissions } from '@chatic/runtime-react';

export type PermissionKind = Parameters<DevicePermissions['status']>[0];
export type KnownPermissionStatus = NonNullable<Awaited<ReturnType<DevicePermissions['status']>>>;
export type PermissionAnswer = NonNullable<Awaited<ReturnType<DevicePermissions['request']>>>;

export type PermissionStep = 'run' | 'prompt' | 'askAgain' | 'settings' | 'unavailable' | 'unknown';
export type AnswerStep = 'run' | 'justRefused' | 'settings' | 'unknown';

export const PERMISSION_KINDS: readonly PermissionKind[] = [
    'NOTIFICATIONS',
    'CAMERA',
    'MICROPHONE',
    'PHOTO_LIBRARY',
    'CONTACTS',
];

export const isUsable = (status: KnownPermissionStatus | null | undefined): boolean =>
    status === 'GRANTED' || status === 'LIMITED';

export const stepBefore = (status: KnownPermissionStatus | null, refusedBefore: boolean): PermissionStep => {
    switch (status) {
        case null:
            return 'unknown';
        case 'BLOCKED':
            return 'settings';
        case 'DENIED':
            return refusedBefore ? 'askAgain' : 'prompt';
        case 'UNAVAILABLE':
            return 'unavailable';
        default:
            return 'run';
    }
};

export const stepAfter = (answer: PermissionAnswer | null, asksOnce: boolean): AnswerStep => {
    switch (answer) {
        case 'GRANTED':
            return 'run';
        case 'DENIED':
            return 'justRefused';
        case 'BLOCKED':
            return asksOnce ? 'justRefused' : 'settings';
        default:
            return 'unknown';
    }
};

export const isTurnedOff = (status: KnownPermissionStatus | null | undefined, refusedBefore: boolean): boolean =>
    status === 'BLOCKED' || (status === 'DENIED' && refusedBefore);
