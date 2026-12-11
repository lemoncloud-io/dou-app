import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { deviceStore, persistStorageOver } from '../../../../storage';

interface RefusedMoveState {
    refused: Record<string, Record<string, true>>;
    markRefused: (accountId: string, cloudId: string) => void;
}

export const useRefusedMoveStore = create<RefusedMoveState>()(
    persist(
        set => ({
            refused: {},
            markRefused: (accountId, cloudId) =>
                set(state => ({
                    refused: { ...state.refused, [accountId]: { ...state.refused[accountId], [cloudId]: true } },
                })),
        }),
        { name: 'chatic.home.refused-cloud-moves', storage: persistStorageOver(deviceStore) }
    )
);

export const isMoveRefused = (
    refused: RefusedMoveState['refused'],
    accountId: string | null,
    cloudId: string | undefined
): boolean => !!accountId && !!cloudId && !!refused[accountId]?.[cloudId];
