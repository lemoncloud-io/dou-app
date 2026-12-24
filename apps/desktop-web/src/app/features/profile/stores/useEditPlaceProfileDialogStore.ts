import { create } from 'zustand';

interface EditPlaceProfileDialogState {
    isOpen: boolean;
    startsOnWorkEmail: boolean;
    open: () => void;
    openOnWorkEmail: () => void;
    close: () => void;
}

export const useEditPlaceProfileDialogStore = create<EditPlaceProfileDialogState>(set => ({
    isOpen: false,
    startsOnWorkEmail: false,
    open: () => set({ isOpen: true, startsOnWorkEmail: false }),
    openOnWorkEmail: () => set({ isOpen: true, startsOnWorkEmail: true }),
    close: () => set({ isOpen: false }),
}));
