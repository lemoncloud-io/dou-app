import type { AvatarRef, ShareDestinationsSnapshot } from '@chatic/runtime-react';

import type { ShareDestination } from '../hooks/useShareDestinations';

export const SNAPSHOT_ROOM_MAX = 300;
export const SNAPSHOT_TITLE_MAX = 200;
export const SNAPSHOT_ID_MAX = 128;

const fitsId = (id: string): boolean => id.length > 0 && id.length <= SNAPSHOT_ID_MAX;

const recordedSrc = (avatar: AvatarRef | undefined): string | undefined => {
    if (!avatar || avatar.kind === 'none') return undefined;
    return avatar.kind === 'inline' ? avatar.src : avatar.legacy;
};

const httpsOnly = (src: string | undefined): string | undefined => {
    if (!src) return undefined;
    try {
        return new URL(src).protocol === 'https:' ? src : undefined;
    } catch {
        return undefined;
    }
};

export const buildShareSnapshot = ({
    cid,
    siteId,
    placeName,
    destinations,
    savedAt,
}: {
    cid: string;
    siteId: string;
    placeName: string;
    destinations: ShareDestination[];
    savedAt: number;
}): ShareDestinationsSnapshot => ({
    version: 1,
    cid,
    siteId,
    placeName: placeName.slice(0, SNAPSHOT_TITLE_MAX),
    savedAt,
    rooms: destinations
        .filter(destination => destination.cid === cid && fitsId(destination.id) && destination.title.trim().length > 0)
        .slice(0, SNAPSHOT_ROOM_MAX)
        .map(destination => {
            const avatarUrl = httpsOnly(recordedSrc(destination.avatar));
            return {
                id: destination.id,
                cid: destination.cid,
                kind: destination.kind,
                title: destination.title.slice(0, SNAPSHOT_TITLE_MAX),
                ...(avatarUrl ? { avatarUrl } : {}),
            };
        }),
});

export const snapshotKey = (snapshot: ShareDestinationsSnapshot): string => JSON.stringify({ ...snapshot, savedAt: 0 });
