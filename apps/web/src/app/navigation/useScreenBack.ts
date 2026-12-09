import { useCallback } from 'react';

import { useNavigateWithTransition } from './usePageTransition';

import { canGoBackInApp, isRewindInFlight, noteRewindStarted } from './stackDepth';

export const useScreenBack = (parent: string): (() => void) => {
    const navigate = useNavigateWithTransition();

    return useCallback(() => {
        if (canGoBackInApp()) {
            noteRewindStarted();
            void navigate(-1);
            return;
        }
        if (isRewindInFlight()) return;
        void navigate(parent, { replace: true, transition: true, direction: 'back' });
    }, [navigate, parent]);
};
