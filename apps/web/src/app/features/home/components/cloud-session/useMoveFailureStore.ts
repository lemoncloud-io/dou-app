import { create } from 'zustand';

import { runtime } from '@chatic/runtime-react';

export type MoveFailureReason = 'anotherAccount' | 'memberAsAnotherUser' | 'unavailable' | 'unknown' | 'network';

interface MoveFailureState {
    failures: Record<string, MoveFailureReason>;
    setFailure: (cloudId: string, reason: MoveFailureReason) => void;
    clearFailure: (cloudId: string) => void;
}

export const useMoveFailureStore = create<MoveFailureState>()(set => ({
    failures: {},
    setFailure: (cloudId, reason) => set(state => ({ failures: { ...state.failures, [cloudId]: reason } })),
    clearFailure: cloudId =>
        set(state => {
            const { [cloudId]: _removed, ...rest } = state.failures;
            return { failures: rest };
        }),
}));

export const moveFailureReasonOf = (result: runtime.session.GuestSaveResult): MoveFailureReason | undefined => {
    if (result.outcome === 'saved') return undefined;
    if (result.outcome === 'retry') return 'network';
    if (result.outcome === 'hidden') return 'unavailable';
    return runtime.session.guestSaveConflictOf(result.error) === 'anotherAccount'
        ? 'anotherAccount'
        : runtime.session.guestSaveConflictOf(result.error) === 'memberAsAnotherUser'
          ? 'memberAsAnotherUser'
          : 'unknown';
};
