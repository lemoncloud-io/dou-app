import * as React from 'react';

import { prefersReducedMotion } from './prefersReducedMotion';
import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';

export const FLIP_KEY_ATTRIBUTE = 'data-flip-key';

export const FLIP_MAX_MOVES = 10;

export interface FlipListOptions {
    duration?: number;
    easing?: string;
    maxMoves?: number;
    enabled?: boolean;
}

interface Point {
    x: number;
    y: number;
}

const MIN_DELTA_PX = 0.5;

interface Row {
    element: HTMLElement;
    key: string;
    top: number;
    height: number;
    at: Point;
}

const measure = (list: HTMLElement): { origin: DOMRect; rows: Row[] } => {
    const origin = list.getBoundingClientRect();
    const rows = Array.from(list.querySelectorAll<HTMLElement>(`[${FLIP_KEY_ATTRIBUTE}]`), element => {
        const box = element.getBoundingClientRect();
        return {
            element,
            key: element.getAttribute(FLIP_KEY_ATTRIBUTE) as string,
            top: box.top,
            height: box.height,
            at: { x: box.left - origin.left + list.scrollLeft, y: box.top - origin.top + list.scrollTop },
        };
    });
    return { origin, rows };
};

const glideFrames = (row: HTMLElement, dx: number, dy: number): Keyframe[] => {
    const own = getComputedStyle(row).transform;
    const rest = own && own !== 'none' ? own : '';
    return [{ transform: `translate(${dx}px, ${dy}px) ${rest}`.trim() }, { transform: rest || 'none' }];
};

const longestIncreasingRun = (values: number[]): number => {
    const tails: number[] = [];
    for (const value of values) {
        let low = 0;
        let high = tails.length;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (tails[mid] < value) low = mid + 1;
            else high = mid;
        }
        tails[low] = value;
    }
    return tails.length;
};

const countChanges = (before: string[], after: string[]): number => {
    const oldIndex = new Map(before.map((key, index) => [key, index]));
    const kept = after.filter(key => oldIndex.has(key));
    const reordered = kept.length - longestIncreasingRun(kept.map(key => oldIndex.get(key) as number));
    return reordered + (after.length - kept.length) + (before.length - kept.length);
};

const isOnScreen = (list: DOMRect): boolean =>
    (list.width > 0 || list.height > 0) && list.bottom > 0 && list.top < window.innerHeight;

const inViewport = (top: number, height: number): boolean => top + height > 0 && top < window.innerHeight;

export const useFlipList = <T extends HTMLElement>(
    listRef: React.RefObject<T | null>,
    keys: readonly string[],
    options: FlipListOptions = {}
): void => {
    const committed = React.useRef<string | null>(null);
    const first = React.useRef<{ signature: string; positions: Map<string, Point> } | null>(null);
    const order = React.useRef<string[]>([]);
    const running = React.useRef(new Map<string, Animation>());
    const optionsRef = React.useRef(options);
    optionsRef.current = options;
    const signature = keys.join('\u0000');

    if (options.enabled !== false && committed.current !== null && committed.current !== signature && listRef.current) {
        const { rows } = measure(listRef.current);
        first.current = { signature, positions: new Map(rows.map(row => [row.key, row.at])) };
    }

    React.useLayoutEffect(() => {
        const list = listRef.current;
        const before = first.current?.signature === signature ? first.current.positions : null;
        first.current = null;
        if (!list) {
            committed.current = null;
            order.current = [];
            return;
        }
        committed.current = signature;
        const {
            duration = MOTION_DURATION_MS.slow,
            easing = MOTION_EASING.emphasized,
            maxMoves = FLIP_MAX_MOVES,
            enabled = true,
        } = optionsRef.current;

        for (const animation of running.current.values()) animation.cancel();
        running.current.clear();

        const { origin, rows } = measure(list);
        const previousOrder = order.current;
        const nextOrder = rows.map(row => row.key);
        order.current = nextOrder;

        if (!before || !enabled) return;
        const moves: { element: HTMLElement; key: string; dx: number; dy: number }[] = [];
        for (const { element, key, top, height, at } of rows) {
            const from = before.get(key);
            if (!from) continue;
            const dx = from.x - at.x;
            const dy = from.y - at.y;
            if (Math.abs(dx) < MIN_DELTA_PX && Math.abs(dy) < MIN_DELTA_PX) continue;
            if (!inViewport(top, height) && !inViewport(top + dy, height)) continue;
            moves.push({ element, key, dx, dy });
        }

        if (moves.length === 0 || prefersReducedMotion() || document.visibilityState === 'hidden') return;
        if (!isOnScreen(origin)) return;
        if (countChanges(previousOrder, nextOrder) > maxMoves) return;

        const glides = moves
            .filter(({ element }) => typeof element.animate === 'function')
            .map(move => ({ ...move, frames: glideFrames(move.element, move.dx, move.dy) }));
        for (const { element, key, frames } of glides) {
            const animation = element.animate(frames, { duration, easing });
            running.current.set(key, animation);
            const release = () => {
                if (running.current.get(key) === animation) running.current.delete(key);
            };
            animation.onfinish = release;
            animation.oncancel = release;
        }
    }, [listRef, signature]);

    React.useLayoutEffect(() => {
        const animations = running.current;
        return () => {
            for (const animation of animations.values()) animation.cancel();
            animations.clear();
        };
    }, []);
};
