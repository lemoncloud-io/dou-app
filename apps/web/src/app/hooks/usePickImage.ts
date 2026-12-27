import { useCallback, useRef } from 'react';

import { prepareAvatar, type PickedAvatar } from '../utils/prepareAvatar';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export interface PickImageOptions {
    onPicked: (avatar: PickedAvatar) => void;
    onError: () => void;
}

export const usePickImage = ({ onPicked, onError }: PickImageOptions) => {
    const inputRef = useRef<HTMLInputElement>(null);

    const open = useCallback(() => inputRef.current?.click(), []);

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
            } catch {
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

    return { open, inputProps };
};
