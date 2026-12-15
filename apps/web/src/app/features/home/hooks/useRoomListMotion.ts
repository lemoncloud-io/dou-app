import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING, useFlipList } from '@chatic/design-system-patterns-mobile';

export const ROOM_LIST_SETTLE_MS = 800;

export interface RoomListMotion<T extends HTMLElement> {
    listRef: RefObject<T | null>;
    animate: boolean;
}

export const useRoomListMotion = <T extends HTMLElement>(keys: readonly string[], scope: string): RoomListMotion<T> => {
    const listRef = useRef<T | null>(null);
    const membership = useMemo(() => [...keys].sort().join('\u0000'), [keys]);
    const windowKey = `${scope}\u0001${membership}`;
    const [settled, setSettled] = useState<string | null>(null);
    const hasRows = keys.length > 0;

    // ratchet-allow useEffect -- a timer that ends the first-load, cache-restore and new-list window
    useEffect(() => {
        if (!hasRows) return;
        const timer = setTimeout(() => setSettled(windowKey), ROOM_LIST_SETTLE_MS);
        return () => {
            clearTimeout(timer);
            setSettled(null);
        };
    }, [hasRows, windowKey]);

    const animate = hasRows && settled === windowKey;

    useFlipList(listRef, keys, {
        duration: MOTION_DURATION_MS.base,
        easing: MOTION_EASING.emphasized,
        enabled: animate,
    });

    return { listRef, animate };
};
