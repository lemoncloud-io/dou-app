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

export const pageAvatarHost = () => ({
    cache: getImageCache(),
    fetch: (url: string): Promise<Response> => fetchImage(url),
    isOnline: (): boolean => navigator.onLine,
    fileOf: async (src: string): Promise<File> => {
        const response = await fetchImage(src);
        const blob = await response.blob();
        if (!response.ok || !blob.type.startsWith('image/')) throw new Error('not an image');
        return new File([blob], 'avatar', { type: blob.type });
    },
});
