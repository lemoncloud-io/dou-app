import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { PhoneCountry } from '@chatic/format/phone';

import { deviceStore, persistStorageOver } from '../../../storage';

export interface GuestJoin {
    phone?: { national: string; country: PhoneCountry };
    at: number;
}

export interface HiddenCloudPrompt {
    cloudId: string;
    path: string;
    access: 'signIn' | 'otherAccount';
}

export interface PendingGuestSave {
    cloudId: string;
    via?: 'move';
}

const SIGN_IN_START_WINDOW_MS = 10 * 60 * 1000;

interface GuestCloudState {
    joins: Record<string, GuestJoin>;
    homeCardDismissed: boolean;
    skipped: Record<string, true>;
    linkable: Record<string, boolean>;
    pendingSave: PendingGuestSave | null;
    signInStartedAt: number | null;
    sheetOpen: boolean;
    sheetHeld: boolean;
    hiddenPrompt: HiddenCloudPrompt | null;
    rememberJoin: (cloudId: string, phone?: GuestJoin['phone']) => void;
    forgetJoin: (cloudId: string) => void;
    dismissHomeCard: () => void;
    skip: (cloudId: string) => void;
    rememberLinkable: (cloudId: string, linkable: boolean | undefined) => void;
    setPendingSave: (pending: PendingGuestSave | null) => void;
    startSignIn: () => void;
    takeSignInStart: () => boolean;
    setSheetOpen: (open: boolean) => void;
    holdSheet: (held: boolean) => void;
    setHiddenPrompt: (prompt: HiddenCloudPrompt | null) => void;
}

export const useGuestCloudStore = create<GuestCloudState>()(
    persist(
        (set, get) => ({
            joins: {},
            homeCardDismissed: false,
            skipped: {},
            linkable: {},
            pendingSave: null,
            signInStartedAt: null,
            sheetOpen: false,
            sheetHeld: false,
            hiddenPrompt: null,
            rememberJoin: (cloudId, phone) =>
                set(state => ({ joins: { ...state.joins, [cloudId]: { phone, at: Date.now() } } })),
            forgetJoin: cloudId =>
                set(state => {
                    if (!state.joins[cloudId]) return state;
                    const { [cloudId]: _forgotten, ...rest } = state.joins;
                    return { joins: rest };
                }),
            dismissHomeCard: () => set({ homeCardDismissed: true }),
            skip: cloudId => set(state => ({ skipped: { ...state.skipped, [cloudId]: true } })),
            rememberLinkable: (cloudId, linkable) =>
                set(state =>
                    linkable === undefined ? state : { linkable: { ...state.linkable, [cloudId]: linkable } }
                ),
            setPendingSave: pendingSave => set({ pendingSave }),
            startSignIn: () => set({ signInStartedAt: Date.now() }),
            takeSignInStart: () => {
                const startedAt = get().signInStartedAt;
                if (startedAt !== null) set({ signInStartedAt: null });
                return startedAt !== null && Date.now() - startedAt < SIGN_IN_START_WINDOW_MS;
            },
            setSheetOpen: sheetOpen => set({ sheetOpen }),
            holdSheet: sheetHeld => set({ sheetHeld }),
            setHiddenPrompt: hiddenPrompt => set({ hiddenPrompt }),
        }),
        {
            name: 'chatic.invite.guest-clouds',
            storage: persistStorageOver(deviceStore),
            partialize: state => ({
                joins: state.joins,
                homeCardDismissed: state.homeCardDismissed,
                skipped: state.skipped,
                linkable: state.linkable,
                pendingSave: state.pendingSave?.via === 'move' ? null : state.pendingSave,
                signInStartedAt: state.signInStartedAt,
            }),
        }
    )
);
