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

const readTranslate = (element: HTMLElement): Point => {
    const match = /^matrix\(([^)]+)\)$/.exec(getComputedStyle(element).transform ?? '');
    if (!match) return { x: 0, y: 0 };
    const parts = match[1].split(',').map(Number);
    return { x: parts[4] || 0, y: parts[5] || 0 };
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
    const positions = React.useRef<Map<string, Point> | null>(null);
    const order = React.useRef<string[]>([]);
    const running = React.useRef(new Map<string, Animation>());
    const optionsRef = React.useRef(options);
    optionsRef.current = options;
    const signature = keys.join('\u0000');

    React.useLayoutEffect(() => {
        const list = listRef.current;
        if (!list) {
            positions.current = null;
            order.current = [];
            return;
        }
        const {
            duration = MOTION_DURATION_MS.slow,
            easing = MOTION_EASING.emphasized,
            maxMoves = FLIP_MAX_MOVES,
            enabled = true,
        } = optionsRef.current;

        const rows = Array.from(list.querySelectorAll<HTMLElement>(`[${FLIP_KEY_ATTRIBUTE}]`));
        const carried = new Map<string, Point>();
        for (const row of rows) {
            const key = row.getAttribute(FLIP_KEY_ATTRIBUTE) as string;
            if (running.current.has(key)) carried.set(key, readTranslate(row));
        }
        for (const animation of running.current.values()) animation.cancel();
        running.current.clear();

        const origin = list.getBoundingClientRect();
        const before = positions.current;
        const previousOrder = order.current;
        const next = new Map<string, Point>();
        const nextOrder: string[] = [];
        const moves: { row: HTMLElement; key: string; dx: number; dy: number }[] = [];
        for (const row of rows) {
            const key = row.getAttribute(FLIP_KEY_ATTRIBUTE) as string;
            const box = row.getBoundingClientRect();
            const at = { x: box.left - origin.left + list.scrollLeft, y: box.top - origin.top + list.scrollTop };
            next.set(key, at);
            nextOrder.push(key);
            const from = before?.get(key);
            if (!from) continue;
            const carry = carried.get(key) ?? { x: 0, y: 0 };
            const dx = from.x + carry.x - at.x;
            const dy = from.y + carry.y - at.y;
            if (Math.abs(dx) < MIN_DELTA_PX && Math.abs(dy) < MIN_DELTA_PX) continue;
            if (!inViewport(box.top, box.height) && !inViewport(box.top + dy, box.height)) continue;
            moves.push({ row, key, dx, dy });
        }
        positions.current = next;
        order.current = nextOrder;

        if (!before || !enabled || moves.length === 0) return;
        if (prefersReducedMotion() || document.visibilityState === 'hidden' || !isOnScreen(origin)) return;
        if (countChanges(previousOrder, nextOrder) > maxMoves) return;

        for (const { row, key, dx, dy } of moves) {
            if (typeof row.animate !== 'function') continue;
            const animation = row.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
                duration,
                easing,
            });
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
