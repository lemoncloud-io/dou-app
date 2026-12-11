import { create } from 'zustand';

const MIN_REMEMBERED_LENGTH = 2;

export interface RoomSearchScope {
    channelId: string;
    cid?: string;
    uid?: string | null;
}

export interface RoomSearchHold {
    channelId: string;
    entryKey: string;
    query: string;
    stepId?: string;
}

interface RoomSearchState {
    lastQueryByRoom: Record<string, string>;
    resume: RoomSearchHold | null;
    remember: (scope: RoomSearchScope, query: string) => void;
    holdOpen: (hold: RoomSearchHold) => void;
    release: () => void;
}

export const roomSearchKey = ({ channelId, cid, uid }: RoomSearchScope): string =>
    `${cid ?? ''}/${uid ?? ''}/${channelId}`;

export const useRoomSearchStore = create<RoomSearchState>(set => ({
    lastQueryByRoom: {},
    resume: null,
    remember: (scope, query) =>
        set(state => {
            const value = query.trim();
            if (value.length > 0 && value.length < MIN_REMEMBERED_LENGTH) return state;
            const key = roomSearchKey(scope);
            if ((state.lastQueryByRoom[key] ?? '') === value) return state;
            const next = { ...state.lastQueryByRoom };
            if (value) next[key] = value;
            else delete next[key];
            return { lastQueryByRoom: next };
        }),
    holdOpen: hold => set({ resume: hold }),
    release: () => set(state => (state.resume === null ? state : { resume: null })),
}));
