import { useLayoutEffect, useMemo, useRef } from 'react';

import { isFreshRow, STACK_IN_MAX_ARRIVALS, type FeedRow } from './useStackInArrivals';

export const isCalmUpdate = (seen: ReadonlySet<string> | null, rows: readonly FeedRow[], now: number): boolean => {
    if (!seen) return true;
    let added = 0;
    for (const row of rows) {
        if (seen.has(row.key)) continue;
        added += 1;
        if (added > STACK_IN_MAX_ARRIVALS || !isFreshRow(row, now)) return false;
    }
    return true;
};

export const useCalmFeed = (rows: readonly FeedRow[]): boolean => {
    const seenRef = useRef<ReadonlySet<string> | null>(null);
    const calm = useMemo(() => isCalmUpdate(seenRef.current, rows, Date.now()), [rows]);
    useLayoutEffect(() => {
        seenRef.current = new Set(rows.map(row => row.key));
    }, [rows]);
    return calm;
};
