import { useCallback } from 'react';
import { useServices } from '../../hooks';
import type { PermissionStatus, WebMessageData } from '@chatic/bridge-messages';

import { PhotoLibraryBridge, type PhotoAccessAnswer } from '../../bridge/PhotoLibraryBridge';

const PHOTO_ANSWER: Record<PhotoAccessAnswer, PermissionStatus> = {
    granted: 'GRANTED',
    limited: 'GRANTED',
    denied: 'DENIED',
    blocked: 'BLOCKED',
};

export const usePermissionHandler = () => {
    const { permissionService, logService: logger } = useServices();

    const handleRequestPermission = useCallback(
        async (message: WebMessageData<'RequestPermission'>) => {
            const { permission } = message.data;

            try {
                const asksThroughLibrary = permission === 'PHOTO_LIBRARY' && PhotoLibraryBridge.canRequestAccess;
                const status = asksThroughLibrary
                    ? PHOTO_ANSWER[await PhotoLibraryBridge.requestAccess()]
                    : await permissionService.request(permission);

                return {
                    type: 'OnRequestPermission' as const,
                    success: true,
                    data: {
                        permission,
                        status,
                    },
                };
            } catch (error: any) {
                logger.error('PERMISSION', 'PermissionHandler error', error);
                return {
                    type: 'OnRequestPermission' as const,
                    success: false,
                    error: { code: 'PERMISSION_ERROR', message: error.message },
                };
            }
        },
        [permissionService, logger]
    );

    const handleGetPermissionStatus = useCallback(
        async (message: WebMessageData<'GetPermissionStatus'>) => {
            const { permission } = message.data;

            try {
                const status = await permissionService.read(permission);
                return { type: 'OnGetPermissionStatus' as const, success: true, data: { permission, status } };
            } catch (error: any) {
                logger.error('PERMISSION', 'Could not read the permission status', error);
                return {
                    type: 'OnGetPermissionStatus' as const,
                    success: false,
                    error: { code: 'PERMISSION_ERROR', message: error.message },
                };
            }
        },
        [permissionService, logger]
    );

    return {
        handleGetPermissionStatus,
        handleRequestPermission,
    };
};
