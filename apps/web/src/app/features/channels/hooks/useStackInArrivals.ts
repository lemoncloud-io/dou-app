import { useLayoutEffect, useMemo, useRef } from 'react';

export const STACK_IN_MAX_ARRIVALS = 10;

export const ARRIVAL_FRESH_MS = 30_000;

export interface FeedRow {
    key: string;
    chatNo?: number;
    createdAtMs?: number;
}

export interface SeenRows {
    keys: ReadonlySet<string>;
    anchorKey: string | undefined;
}

const NONE: ReadonlySet<string> = new Set();

const isNumbered = (row: FeedRow): boolean => !!row.chatNo && row.chatNo > 0;

export const isFreshRow = (row: FeedRow, now: number): boolean =>
    row.createdAtMs !== undefined && Math.abs(now - row.createdAtMs) <= ARRIVAL_FRESH_MS;

export const seenRowsOf = (rows: readonly FeedRow[]): SeenRows => {
    let anchorKey: string | undefined;
    for (let index = rows.length - 1; index >= 0 && anchorKey === undefined; index -= 1) {
        if (isNumbered(rows[index])) anchorKey = rows[index].key;
    }
    return { keys: new Set(rows.map(row => row.key)), anchorKey };
};

export const pickStackInArrivals = (
    seen: SeenRows | null,
    rows: readonly FeedRow[],
    now: number
): ReadonlySet<string> => {
    if (!seen || seen.anchorKey === undefined) return NONE;
    const arrivals = new Set<string>();
    let added = 0;
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (row.key === seen.anchorKey) return added > STACK_IN_MAX_ARRIVALS ? NONE : arrivals;
        if (seen.keys.has(row.key) || !isNumbered(row)) continue;
        added += 1;
        if (isFreshRow(row, now)) arrivals.add(row.key);
    }
    return NONE;
};

export const useStackInArrivals = (rows: readonly FeedRow[], live: boolean): ReadonlySet<string> => {
    const seenRef = useRef<SeenRows | null>(null);

    const arrivals = useMemo(
        () => (live ? pickStackInArrivals(seenRef.current, rows, Date.now()) : NONE),
        [rows, live]
    );

    useLayoutEffect(() => {
        seenRef.current = seenRowsOf(rows);
    }, [rows]);

    return arrivals;
};
