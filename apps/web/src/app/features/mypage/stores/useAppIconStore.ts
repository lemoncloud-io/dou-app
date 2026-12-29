import { create } from 'zustand';

import type { AppIconOption } from '@chatic/bridge-messages';

interface AppIconState {
    isSupported: boolean;
    currentIcon: string | null;
    availableIcons: AppIconOption[];
}

export const useAppIconStore = create<AppIconState>(() => ({
    isSupported: false,
    currentIcon: 'default',
    availableIcons: [],
}));
