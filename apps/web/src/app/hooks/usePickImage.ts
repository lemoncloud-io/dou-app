import { useCallback, useRef } from 'react';

import { logger } from '@chatic/logger';

import { usePermissionGate } from '../features/permissions/hooks/usePermissionGate';
import { prepareAvatar, type PickedAvatar } from '../utils/prepareAvatar';

import type { PickImageError } from '../utils/pickImageError';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const CAMERA_TAP_WINDOW_MS = 800;

export interface PickPreparedOptions<T> {
    prepare: (file: File) => Promise<T>;
    onPicked: (picked: T) => void;
    onError: (error: PickImageError) => void;
    onCameraLate?: () => void;
    albumLabel?: string;
}

export type PickImageOptions = Omit<PickPreparedOptions<PickedAvatar>, 'prepare'>;

export const usePickPrepared = <T>({
    prepare,
    onPicked,
    onError,
    onCameraLate,
    albumLabel,
}: PickPreparedOptions<T>) => {
    const camera = usePermissionGate('CAMERA', false);
    const inputRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const latestPick = useRef(new WeakMap<HTMLInputElement, File>());

    const open = useCallback(() => inputRef.current?.click(), []);

    const openCamera = useCallback(() => {
        const tappedAt = Date.now();
        void camera.start({
            onReady: () => {
                if (Date.now() - tappedAt <= CAMERA_TAP_WINDOW_MS) cameraRef.current?.click();
                else if (cameraRef.current) onCameraLate?.();
            },
            alternative: albumLabel ? { label: albumLabel, run: open } : undefined,
        });
    }, [camera, onCameraLate, albumLabel, open]);

    const handleChange = useCallback(
        async (event: React.ChangeEvent<HTMLInputElement>) => {
            const input = event.target;
            const file = input.files?.[0];
            if (!file) return;
            latestPick.current.set(input, file);
            try {
                if (file.size > MAX_IMAGE_SIZE) {
                    onError('tooLarge');
                    return;
                }
                onPicked(await prepare(file));
            } catch (error) {
                logger.warn('PROFILE', 'image encoding failed', {
                    error,
                    data: { sizeBytes: file.size, type: file.type },
                });
                if (latestPick.current.get(input) === file) onError('unreadable');
            } finally {
                if (latestPick.current.get(input) === file) input.value = '';
            }
        },
        [prepare, onPicked, onError]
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

export const usePickImage = (options: PickImageOptions) => usePickPrepared({ ...options, prepare: prepareAvatar });
