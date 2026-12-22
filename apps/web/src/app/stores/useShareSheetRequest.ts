import { create } from 'zustand';

interface ShareSheetRequestState {
    search: string | null;
    open: (search: string) => void;
    close: (search?: string) => void;
}

export const useShareSheetRequest = create<ShareSheetRequestState>(set => ({
    search: null,
    open: search => set({ search }),
    close: search => set(state => (search === undefined || state.search === search ? { search: null } : state)),
}));
