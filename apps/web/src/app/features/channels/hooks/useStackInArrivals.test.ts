import { renderHook } from '@testing-library/react';

import {
    ARRIVAL_FRESH_MS,
    pickStackInArrivals,
    seenRowsOf,
    STACK_IN_MAX_ARRIVALS,
    useStackInArrivals,
    type FeedRow,
} from './useStackInArrivals';

const NOW = 1_800_000_000_000;

const row = (key: string, chatNo?: number, ageMs = 0): FeedRow => ({ key, chatNo, createdAtMs: NOW - ageMs });
const numbered = (...keys: string[]): FeedRow[] => keys.map((key, index) => row(key, index + 1));
const pick = (seen: FeedRow[] | null, next: FeedRow[]) => [
    ...pickStackInArrivals(seen ? seenRowsOf(seen) : null, next, NOW),
];

describe('pickStackInArrivals', () => {
    it('picks rows added after the newest numbered row already drawn', () => {
        expect(pick(numbered('a', 'b'), numbered('a', 'b', 'c', 'd'))).toEqual(['d', 'c']);
    });

    it('picks nothing on the first draw, which covers a cache restore and the first page', () => {
        expect(pick(null, numbered('a', 'b'))).toEqual([]);
        expect(pick([], numbered('a'))).toEqual([]);
    });

    it('ignores an older page loaded above the drawn rows', () => {
        const all = numbered('a', 'b', 'c', 'd');
        expect(pick(all.slice(2), all)).toEqual([]);
    });

    it('picks nothing when the newest drawn row is gone, as after switching rooms', () => {
        expect(pick(numbered('x', 'y'), numbered('a', 'b'))).toEqual([]);
    });

    it('still picks a message from someone else while my send is pending or failed below it', () => {
        const [a, b, c] = numbered('a', 'b', 'c');
        const pending = row('mine-pending');
        expect(pick([a, b, pending], [a, b, c, pending])).toEqual(['c']);
    });

    it('leaves a catch-up row created long ago still, as the newest page after opening from cache or returning', () => {
        const [a, b] = numbered('a', 'b');
        const stale = row('stale', 3, ARRIVAL_FRESH_MS + 1);
        const live = row('live', 4);
        expect(pick([a, b], [a, b, stale, live])).toEqual(['live']);
    });

    it('lays a bulk catch-up out at once', () => {
        const many = Array.from({ length: STACK_IN_MAX_ARRIVALS + 1 }, (_, index) => row(`n${index}`, index + 2));
        const a = row('a', 1);
        expect(pick([a], [a, ...many])).toEqual([]);
        expect(pick([a], [a, ...many.slice(1)])).toHaveLength(STACK_IN_MAX_ARRIVALS);
    });
});

describe('useStackInArrivals', () => {
    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(NOW));
    afterEach(() => jest.restoreAllMocks());

    it('marks a row that arrives after the first draw while the room is live, once', () => {
        const { result, rerender } = renderHook(({ rows, live }) => useStackInArrivals(rows, live), {
            initialProps: { rows: numbered('a', 'b'), live: true },
        });
        expect(result.current.size).toBe(0);

        rerender({ rows: numbered('a', 'b', 'c'), live: true });
        expect([...result.current]).toEqual(['c']);

        rerender({ rows: numbered('a', 'b', 'c'), live: true });
        expect(result.current.size).toBe(0);

        rerender({ rows: numbered('a', 'b', 'c', 'd'), live: true });
        expect([...result.current]).toEqual(['d']);
    });

    it('marks nothing while the room is not live, and does not replay those rows later', () => {
        const { result, rerender } = renderHook(({ rows, live }) => useStackInArrivals(rows, live), {
            initialProps: { rows: numbered('a'), live: false },
        });
        rerender({ rows: numbered('a', 'b'), live: false });
        expect(result.current.size).toBe(0);

        rerender({ rows: numbered('a', 'b'), live: true });
        expect(result.current.size).toBe(0);
    });
});
