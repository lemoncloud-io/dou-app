import { perfNow } from '@chatic/perf';

import { ImageCache, type ImageLoadReport } from './imageCache';
import { IndexedDbImageCacheStore } from './imageCacheStore';

export type ImageLoadObserver = () => ((report: ImageLoadReport) => void) | undefined;

let shared: ImageCache | null = null;
let loadObserver: ImageLoadObserver | undefined;

export const setImageLoadObserver = (observer: ImageLoadObserver | undefined): void => {
    loadObserver = observer;
};

const fetchImage = (url: string, signal?: AbortSignal): Promise<Response> =>
    fetch(url, { mode: 'cors', credentials: 'omit', signal });

const createCache = (): ImageCache =>
    new ImageCache({
        store: typeof indexedDB === 'undefined' ? null : new IndexedDbImageCacheStore(indexedDB),
        fetch: fetchImage,
        createObjectURL: blob => URL.createObjectURL(blob),
        revokeObjectURL: url => URL.revokeObjectURL(url),
        observe: () => loadObserver?.(),
        elapsed: perfNow,
    });

export const getImageCache = (): ImageCache => (shared ??= createCache());

export const setImageCacheForTest = (cache: ImageCache | null): void => {
    shared = cache;
};

const AVATAR_FETCH_LIMIT_MS = 20_000;

const fetchAvatar = (url: string): Promise<Response> => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), AVATAR_FETCH_LIMIT_MS);
    return fetchImage(url, controller.signal);
};

export const pageAvatarHost = () => ({
    cache: getImageCache(),
    fetch: fetchAvatar,
    isOnline: (): boolean => navigator.onLine,
    fileOf: async (src: string): Promise<File> => {
        const response = await fetchAvatar(src);
        const blob = await response.blob();
        if (!response.ok || !blob.type.startsWith('image/')) throw new Error('not an image');
        return new File([blob], 'avatar', { type: blob.type });
    },
});
