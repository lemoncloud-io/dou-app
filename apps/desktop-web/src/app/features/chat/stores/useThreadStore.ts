import { create } from 'zustand';

export interface ThreadReadFloor {
    channelId: string;
    of: (rootId: string) => number;
}

interface ThreadState {
    openRootId: string | null;
    openChannelId: string | null;
    openReadNo: number;
    readFloor: ThreadReadFloor | null;
    open: (rootId: string, channelId: string) => void;
    close: () => void;
    setReadFloor: (readFloor: ThreadReadFloor | null) => void;
}

export const useThreadStore = create<ThreadState>(set => ({
    openRootId: null,
    openChannelId: null,
    openReadNo: 0,
    readFloor: null,
    open: (rootId, channelId) =>
        set(state => ({
            openRootId: rootId,
            openChannelId: channelId,
            openReadNo: state.readFloor?.channelId === channelId ? state.readFloor.of(rootId) : 0,
        })),
    close: () => set({ openRootId: null, openChannelId: null, openReadNo: 0 }),
    setReadFloor: readFloor => set({ readFloor }),
}));
