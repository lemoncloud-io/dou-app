import { useRef } from 'react';

import { isPendingUploadSlot } from '@chatic/runtime-react';
import { RoomMediaGrid, type RoomMediaGridProps } from '@chatic/design-system-patterns-mobile';

import { useCachedImages, type CachedImage, type CachedImageRequest } from '../hooks/useCachedImages';
import { useImageAddressRefresh } from '../hooks/useImageAddressRefresh';
import { useInView } from '../hooks/useInView';
import { imageCacheKey } from '@chatic/host-web-browser';
import type { RoomFileEntry } from '../utils/roomFiles';

type RoomMediaSize = 'thumb' | 'original';

export const roomMediaRequest = (
    entry: RoomFileEntry,
    cid: string,
    size: RoomMediaSize
): CachedImageRequest | undefined => {
    const media = entry.media;
    const slot = entry.chat.upload$$?.[entry.idx];
    if (!media || media.state !== 'ready' || !slot || isPendingUploadSlot(slot) || !slot.id) return undefined;
    const url = size === 'thumb' ? media.preview : media.src;
    if (!url) return undefined;
    const variant = size === 'thumb' ? (slot.thumbUrl ? 'thumb' : 'org') : slot.orgUrl ? 'org' : 'thumb';
    return { key: imageCacheKey(entry.chat.cid || cid, slot.id, variant), variant, url };
};

export const drawnImage = (image: CachedImage | undefined, fallback: string | undefined): string | undefined =>
    !image ? fallback : image.status === 'pending' ? undefined : image.src;

interface RoomMediaMonthGridProps extends Omit<RoomMediaGridProps, 'items' | 'onImageError'> {
    entries: readonly RoomFileEntry[];
    cid: string;
}

export const RoomMediaMonthGrid = ({ entries, cid, ...grid }: RoomMediaMonthGridProps) => {
    const [ref, inView] = useInView();
    const refresh = useImageAddressRefresh();
    const refreshed = useRef(new Set<string>());

    const { images, reject } = useCachedImages(
        entries.map(entry => (inView ? roomMediaRequest(entry, cid, 'thumb') : undefined))
    );

    const onImageError = (key: string) => {
        const index = entries.findIndex(entry => entry.key === key);
        const entry = entries[index];
        if (!entry || reject(index)) return;
        const src = entry.media?.preview;
        const slot = entry.chat.upload$$?.[entry.idx];
        if (!src || !entry.chatId || !slot || isPendingUploadSlot(slot)) return;
        if (refreshed.current.has(entry.chatId)) return;
        refreshed.current.add(entry.chatId);
        void refresh({ cid: entry.chat.cid || cid, chatId: entry.chatId, src });
    };

    return (
        <div ref={ref}>
            <RoomMediaGrid
                {...grid}
                items={entries.map((entry, index) => ({
                    key: entry.key,
                    src: inView ? drawnImage(images[index], entry.media?.preview) : undefined,
                    kind: entry.media?.kind ?? 'image',
                }))}
                onImageError={onImageError}
            />
        </div>
    );
};
