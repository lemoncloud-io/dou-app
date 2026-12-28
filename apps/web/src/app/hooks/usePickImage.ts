import { useCallback, useRef } from 'react';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';

import { cameraAccess } from '../bridge/cameraAccess';
import { prepareAvatar, type PickedAvatar } from '../utils/prepareAvatar';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const CAMERA_TAP_WINDOW_MS = 800;

export type CameraBlockReason = 'refused' | 'late';

export interface PickImageOptions {
    onPicked: (avatar: PickedAvatar) => void;
    onError: () => void;
    onCameraBlocked?: (reason: CameraBlockReason) => void;
}

export const usePickImage = ({ onPicked, onError, onCameraBlocked }: PickImageOptions) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);

    const open = useCallback(() => inputRef.current?.click(), []);

    const openCamera = useCallback(() => {
        if (runtime.media.cameraPermission === null || cameraAccess.isGranted()) {
            cameraRef.current?.click();
            return;
        }
        const tappedAt = Date.now();
        void cameraAccess.request().then(access => {
            if (access === 'refused') onCameraBlocked?.('refused');
            else if (Date.now() - tappedAt <= CAMERA_TAP_WINDOW_MS) cameraRef.current?.click();
            else onCameraBlocked?.('late');
        });
    }, [onCameraBlocked]);

    const handleChange = useCallback(
        async (event: React.ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.size > MAX_IMAGE_SIZE) {
                onError();
                return;
            }
            try {
                onPicked(await prepareAvatar(file));
            } catch (error) {
                logger.warn('PROFILE', 'image encoding failed', {
                    error,
                    data: { sizeBytes: file.size, type: file.type },
                });
                onError();
            }
        },
        [onPicked, onError]
    );

    const inputProps = {
        ref: inputRef,
        type: 'file' as const,
        accept: 'image/jpeg,image/png,image/webp',
        className: 'hidden',
        onChange: handleChange,
    };

    const cameraInputProps = { ...inputProps, ref: cameraRef, capture: 'environment' as const };

    return { open, openCamera, inputProps, cameraInputProps };
};
