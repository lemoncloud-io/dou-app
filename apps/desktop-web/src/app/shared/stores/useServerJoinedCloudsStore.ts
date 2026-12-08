import { create } from 'zustand';

export interface ServerJoinedCloud {
    id: string;
    name?: string;
    isOwner?: boolean;
}

interface ServerJoinedCloudsState {
    accountId: string | null;
    list: ServerJoinedCloud[] | null;
    setList: (accountId: string | null, list: ServerJoinedCloud[]) => void;
    clear: () => void;
}

export const useServerJoinedCloudsStore = create<ServerJoinedCloudsState>()(set => ({
    accountId: null,
    list: null,
    setList: (accountId, list) => set({ accountId, list }),
    clear: () => set({ accountId: null, list: null }),
}));
