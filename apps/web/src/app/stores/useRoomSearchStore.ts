import { create } from 'zustand';

const MIN_REMEMBERED_LENGTH = 2;

export interface RoomSearchScope {
    channelId: string;
    cid?: string;
    uid?: string | null;
}

interface RoomSearchState {
    lastQueryByRoom: Record<string, string>;
    remember: (scope: RoomSearchScope, query: string) => void;
}

export const roomSearchKey = ({ channelId, cid, uid }: RoomSearchScope): string =>
    `${cid ?? ''}/${uid ?? ''}/${channelId}`;

export const useRoomSearchStore = create<RoomSearchState>(set => ({
    lastQueryByRoom: {},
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
}));

export const roomSearchPath = (searchRoot: string, scope: RoomSearchScope): string => {
    const params = new URLSearchParams({ channel: scope.channelId });
    if (scope.cid) params.set('cid', scope.cid);
    const last = useRoomSearchStore.getState().lastQueryByRoom[roomSearchKey(scope)];
    if (last) params.set('q', last);
    return `${searchRoot}?${params.toString()}`;
};
