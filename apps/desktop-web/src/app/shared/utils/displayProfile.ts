import { firstAvatar, type AvatarRef } from '@chatic/runtime-react';

import type { PlaceProfileEntry } from '../stores/useSiteProfilesStore';

export interface ResolvedDisplay {
    name: string;
    avatar: AvatarRef;
}

export const resolveDisplay = (
    place: PlaceProfileEntry | undefined,
    fallbackName: string,
    fallbackAvatar: AvatarRef | undefined
): ResolvedDisplay => ({
    name: place?.nick?.trim() || fallbackName,
    avatar: firstAvatar(place?.avatar, fallbackAvatar),
});
