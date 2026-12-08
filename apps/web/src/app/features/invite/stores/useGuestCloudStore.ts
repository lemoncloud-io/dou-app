import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { PhoneCountry } from '@chatic/format/phone';

import { deviceStore, persistStorageOver } from '../../../storage';

export interface GuestSignInCard {
    cloudId: string;
    phone?: { national: string; country: PhoneCountry };
    saveFailed?: 'conflict' | 'retry';
}

export interface HiddenCloudPrompt {
    cloudId: string;
    path: string;
    access: 'signIn' | 'otherAccount';
}

export interface PendingGuestSave {
    cloudId: string;
    channelId?: string;
}

interface GuestCloudState {
    cards: Record<string, GuestSignInCard>;
    skipped: Record<string, true>;
    linkable: Record<string, boolean>;
    pendingSave: PendingGuestSave | null;
    sheetOpen: boolean;
    sheetHeld: boolean;
    hiddenPrompt: HiddenCloudPrompt | null;
    showCard: (channelId: string, card: GuestSignInCard) => void;
    dismissCard: (channelId: string) => void;
    markCardFailed: (channelId: string, failure: 'conflict' | 'retry') => void;
    skip: (cloudId: string) => void;
    rememberLinkable: (cloudId: string, linkable: boolean | undefined) => void;
    setPendingSave: (pending: PendingGuestSave | null) => void;
    setSheetOpen: (open: boolean) => void;
    holdSheet: (held: boolean) => void;
    setHiddenPrompt: (prompt: HiddenCloudPrompt | null) => void;
}

export const useGuestCloudStore = create<GuestCloudState>()(
    persist(
        set => ({
            cards: {},
            skipped: {},
            linkable: {},
            pendingSave: null,
            sheetOpen: false,
            sheetHeld: false,
            hiddenPrompt: null,
            showCard: (channelId, card) => set(state => ({ cards: { ...state.cards, [channelId]: card } })),
            dismissCard: channelId =>
                set(state => {
                    if (!state.cards[channelId]) return state;
                    const { [channelId]: _dismissed, ...rest } = state.cards;
                    return { cards: rest };
                }),
            markCardFailed: (channelId, failure) =>
                set(state => {
                    const card = state.cards[channelId];
                    if (!card) return state;
                    return { cards: { ...state.cards, [channelId]: { ...card, saveFailed: failure } } };
                }),
            skip: cloudId => set(state => ({ skipped: { ...state.skipped, [cloudId]: true } })),
            rememberLinkable: (cloudId, linkable) =>
                set(state =>
                    linkable === undefined ? state : { linkable: { ...state.linkable, [cloudId]: linkable } }
                ),
            setPendingSave: pendingSave => set({ pendingSave }),
            setSheetOpen: sheetOpen => set({ sheetOpen }),
            holdSheet: sheetHeld => set({ sheetHeld }),
            setHiddenPrompt: hiddenPrompt => set({ hiddenPrompt }),
        }),
        {
            name: 'chatic.invite.guest-clouds',
            storage: persistStorageOver(deviceStore),
            partialize: state => ({
                cards: state.cards,
                skipped: state.skipped,
                linkable: state.linkable,
                pendingSave: state.pendingSave,
            }),
        }
    )
);
