import { create } from 'zustand';

import type { AvatarRef } from '@chatic/runtime-react';

export interface ProfilePanelTarget {
    userId: string;
    fallbackName?: string;
    fallbackAvatar?: AvatarRef;
    colorSeed?: string;
    isOwner?: boolean;
    isMe?: boolean;
}

interface ProfilePanelState {
    target: ProfilePanelTarget | null;
    open: (target: ProfilePanelTarget) => void;
    close: () => void;
}

export const useProfilePanelStore = create<ProfilePanelState>(set => ({
    target: null,
    open: target => set({ target }),
    close: () => set({ target: null }),
}));
