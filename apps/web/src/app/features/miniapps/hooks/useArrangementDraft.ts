import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import {
    hide,
    normalizeArrangements,
    reorderShown,
    arrangeIds,
    sameArrangement,
    settled,
    splitHidden,
    undoHide,
    undoUnhide,
    unhide,
    type MiniAppArrangement,
} from '../utils/arrangement';
import type { useMiniAppArrangement } from './useMiniAppArrangement';

interface Held {
    scope: string;
    value: MiniAppArrangement;
}

const heldIn = (state: unknown, scope: string): Held | null => {
    const kept = (state as { arranging?: unknown } | null)?.arranging;
    const value = normalizeArrangements(kept)[scope];
    return value ? { scope, value } : null;
};

export const useArrangementDraft = (ids: string[], arranging: ReturnType<typeof useMiniAppArrangement>) => {
    const { scope, arrangement, save } = arranging;
    const { state } = useLocation();
    const [held, setHeld] = useState<Held | null>(() => heldIn(state, scope));
    const valueOf = (from: Held | null) => (from?.scope === scope ? from.value : arrangement);
    const draft = valueOf(held);
    const edit = (step: (from: MiniAppArrangement) => MiniAppArrangement) =>
        setHeld(from => ({ scope, value: step(valueOf(from)) }));

    return {
        ...splitHidden(ids, draft),
        hiddenIds: draft.hidden,
        favoritesOn: !draft.favoritesOff,
        isChanged: !sameArrangement(ids, arrangement, draft),
        historyState: { arranging: { [scope]: draft } },
        reorder: (shown: string[]) =>
            edit(from => ({ ...from, order: reorderShown(arrangeIds(ids, from.order), shown) })),
        showFavorites: (on: boolean) => edit(from => ({ ...from, favoritesOff: !on })),
        hide: (id: string) => {
            edit(from => hide(from, id));
            return () => edit(from => undoHide(from, id));
        },
        unhide: (id: string) => {
            const after = unhide(draft, ids, id);
            edit(() => after);
            return () => edit(from => undoUnhide(from, draft, after, id));
        },
        save: () => {
            const { order, hidden, favoritesOff } = settled(ids, arrangement, draft);
            save({ order, hidden, favoritesOff });
        },
    };
};
