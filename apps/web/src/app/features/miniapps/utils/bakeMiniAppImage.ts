import { decodeImage, toUploadFile } from '@chatic/host-web-browser';
import { planPhotoEdit, type PhotoEdit } from '@chatic/design-system-patterns-mobile';

import type { MiniAppImageSlot } from './miniAppDetails';

export const MINI_APP_IMAGE_MAX_BYTES = 1_000_000;

const MAX_EDGE: Record<MiniAppImageSlot, number> = { thumbnail: 512, cover: 1280 };
const QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];

const encode = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
    new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));

export const bakeMiniAppImage = async (source: File, edit: PhotoEdit, slot: MiniAppImageSlot): Promise<File | null> => {
    const decoded = await decodeImage(source);
    if (!decoded) return null;
    const plan = planPhotoEdit(decoded, edit, { maxEdge: MAX_EDGE[slot] });
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, plan.width, plan.height);
    context.setTransform(...plan.matrix);
    context.drawImage(decoded.image, 0, 0, decoded.width, decoded.height);
    try {
        for (const quality of QUALITIES) {
            const blob = await encode(canvas, quality);
            if (!blob) return null;
            if (blob.size <= MINI_APP_IMAGE_MAX_BYTES) return toUploadFile(blob, source, 'image/jpeg', `-${slot}`);
        }
        return null;
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
};
