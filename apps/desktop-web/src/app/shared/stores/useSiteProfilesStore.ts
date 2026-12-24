import { create } from 'zustand';

import { recordAvatar, type AvatarRef } from '@chatic/runtime-react';

export interface PlaceProfileEntry {
    nick?: string;
    avatar?: AvatarRef;
}

export const toProfileMap = (
    list:
        | ReadonlyArray<{ uid?: string; nick?: string; cid?: string; uploadId?: string; thumbnail?: string }>
        | undefined
): Record<string, PlaceProfileEntry> => {
    const map: Record<string, PlaceProfileEntry> = {};
    for (const item of list ?? []) {
        if (item.uid) map[item.uid] = { nick: item.nick, avatar: recordAvatar(item) };
    }
    return map;
};

interface SiteProfilesState {
    profiles: Record<string, PlaceProfileEntry>;
    setAll: (profiles: Record<string, PlaceProfileEntry>) => void;
    reset: () => void;
}

export const useSiteProfilesStore = create<SiteProfilesState>(set => ({
    profiles: {},
    setAll: profiles => set({ profiles }),
    reset: () => set({ profiles: {} }),
}));
