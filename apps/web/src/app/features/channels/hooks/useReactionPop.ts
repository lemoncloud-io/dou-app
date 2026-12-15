import { useCallback, useLayoutEffect, useRef } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { ALWAYS_LIVE, canPlayRoomMotion, type RoomMotionGate } from './useRoomMotion';

interface ReactionCount {
    emoji: string;
    count: number;
}

export type ReactionPop = 'added' | 'raised';

export const pickReactionPops = (
    previous: ReadonlyMap<string, number> | null,
    next: readonly ReactionCount[]
): Map<string, ReactionPop> => {
    const pops = new Map<string, ReactionPop>();
    if (!previous) return pops;
    for (const { emoji, count } of next) {
        const before = previous.get(emoji);
        if (before === undefined) pops.set(emoji, 'added');
        else if (count > before) pops.set(emoji, 'raised');
    }
    return pops;
};

const keyframesOf = (pop: ReactionPop): Keyframe[] =>
    pop === 'added'
        ? [
              { transform: 'scale(0.6)', opacity: 0 },
              { transform: 'scale(1)', opacity: 1 },
          ]
        : [{ transform: 'scale(0.88)' }, { transform: 'scale(1)' }];

export const useReactionPop = (tallies: readonly ReactionCount[], gate: RoomMotionGate = ALWAYS_LIVE) => {
    const chipsRef = useRef(new Map<string, HTMLElement>());
    const countsRef = useRef<Map<string, number> | null>(null);

    const callbacksRef = useRef(new Map<string, (node: HTMLElement | null) => void>());

    const chipRef = useCallback((emoji: string) => {
        let callback = callbacksRef.current.get(emoji);
        if (!callback) {
            callback = (node: HTMLElement | null) => {
                if (node) chipsRef.current.set(emoji, node);
                else chipsRef.current.delete(emoji);
            };
            callbacksRef.current.set(emoji, callback);
        }
        return callback;
    }, []);

    useLayoutEffect(() => {
        const pops = pickReactionPops(countsRef.current, tallies);
        countsRef.current = new Map(tallies.map(({ emoji, count }) => [emoji, count]));
        if (pops.size === 0 || !canPlayRoomMotion(gate)) return;
        for (const [emoji, pop] of pops) {
            const node = chipsRef.current.get(emoji);
            if (!node || typeof node.animate !== 'function') continue;
            node.animate(keyframesOf(pop), {
                duration: pop === 'added' ? MOTION_DURATION_MS.base : MOTION_DURATION_MS.fast,
                easing: MOTION_EASING.spring,
            });
        }
    }, [tallies, gate]);

    return chipRef;
};
