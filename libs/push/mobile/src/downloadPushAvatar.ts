import { PUSH_AVATAR_MAX_FILE_BYTES } from './PushAvatarStore';
import type { PushAvatarDownload } from './PushAvatarUploads';

export const PUSH_AVATAR_DOWNLOAD_TIMEOUT_MS = 20_000;

const IMAGE_STARTS = ['/9j/', 'iVBORw0KGgo', 'UklGR', 'R0lGOD'];

const isImage = (base64: string): boolean => IMAGE_STARTS.some(start => base64.startsWith(start));

const base64Of = (blob: Blob): Promise<string | null> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const [, base64] = String(reader.result ?? '').split(';base64,');
            resolve(base64 && isImage(base64) ? base64 : null);
        };
        reader.onerror = () => reject(new Error('unreadable photo'));
        reader.readAsDataURL(blob);
    });

export const downloadPushAvatar = async (address: string): Promise<PushAvatarDownload> => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), PUSH_AVATAR_DOWNLOAD_TIMEOUT_MS);
    try {
        const response = await fetch(address, {
            headers: { 'Cache-Control': 'no-store' },
            signal: abort.signal,
        });
        const { status } = response;
        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
            return { status, base64: null };
        }
        const blob = await response.blob();
        const base64 = blob.size > PUSH_AVATAR_MAX_FILE_BYTES ? null : await base64Of(blob);
        return { status, base64 };
    } finally {
        clearTimeout(timer);
    }
};
