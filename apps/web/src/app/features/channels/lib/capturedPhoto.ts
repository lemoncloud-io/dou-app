import { runtime } from '@chatic/runtime-react';

const CAPTURE = { mediaType: 'photo', includeBase64: true, maxWidth: 4096, maxHeight: 4096, quality: 0.9 } as const;

export const capturePhotoInApp = async (): Promise<File | null> => {
    const captured = await runtime.media.camera?.capture(CAPTURE);
    const asset = captured?.assets?.[0];
    if (!asset?.base64) return null;
    const bytes = Uint8Array.from(atob(asset.base64), char => char.charCodeAt(0));
    const type = !asset.type || asset.type === 'image/jpg' ? 'image/jpeg' : asset.type;
    return new File([bytes], asset.fileName || 'photo.jpg', { type });
};
