import type { SeqRange } from './types';

export const clampToFloor = (stored: SeqRange | null, floor: number): SeqRange | null =>
    stored && stored.high >= floor ? { low: Math.max(stored.low, floor), high: stored.high } : null;

export const emptyBelow = (top: number): SeqRange => ({ low: top + 1, high: top });

export const nextWindow = (
    confirmed: SeqRange,
    { floor, top, pageSize }: { floor: number; top: number; pageSize: number }
): SeqRange | null => {
    if (confirmed.high < top) return { low: confirmed.high + 1, high: Math.min(top, confirmed.high + pageSize) };
    if (confirmed.low > floor) return { low: Math.max(floor, confirmed.low - pageSize), high: confirmed.low - 1 };
    return null;
};

export const widen = (confirmed: SeqRange | null, added: SeqRange): SeqRange => {
    if (!confirmed) return added;
    const touches = added.low <= confirmed.high + 1 && added.high >= confirmed.low - 1;
    if (touches) return { low: Math.min(confirmed.low, added.low), high: Math.max(confirmed.high, added.high) };
    return added.high > confirmed.high ? added : confirmed;
};

export const sameRange = (left: SeqRange | null, right: SeqRange | null): boolean =>
    left?.low === right?.low && left?.high === right?.high;
