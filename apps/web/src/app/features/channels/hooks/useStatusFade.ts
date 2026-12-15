import { useLayoutEffect, useRef, type RefObject } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { ALWAYS_LIVE, canPlayRoomMotion, type RoomMotionGate } from './useRoomMotion';

export const useStatusFade = (
    ref: RefObject<HTMLElement | null>,
    status: string,
    gate: RoomMotionGate = ALWAYS_LIVE
): void => {
    const shownRef = useRef(status);

    useLayoutEffect(() => {
        if (shownRef.current === status) return;
        shownRef.current = status;
        const node = ref.current;
        if (!node || typeof node.animate !== 'function' || !canPlayRoomMotion(gate)) return;
        const animation = node.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
        });
        return () => animation.cancel();
    }, [ref, status, gate]);
};
