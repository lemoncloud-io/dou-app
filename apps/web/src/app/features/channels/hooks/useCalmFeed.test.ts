import { ARRIVAL_FRESH_MS, STACK_IN_MAX_ARRIVALS, type FeedRow } from './useStackInArrivals';
import { isCalmUpdate } from './useCalmFeed';

const NOW = 1_800_000_000_000;
const row = (key: string, ageMs = 0): FeedRow => ({ key, chatNo: 1, createdAtMs: NOW - ageMs });

describe('isCalmUpdate', () => {
    it('is calm on the first draw and for a few fresh rows', () => {
        expect(isCalmUpdate(null, [row('a')], NOW)).toBe(true);
        expect(isCalmUpdate(new Set(['a']), [row('a'), row('b'), row('c')], NOW)).toBe(true);
    });

    it('is not calm when a new row was created long ago, as in a catch-up page', () => {
        expect(isCalmUpdate(new Set(['a']), [row('a'), row('b', ARRIVAL_FRESH_MS + 1)], NOW)).toBe(false);
    });

    it('is not calm for a bulk update', () => {
        const many = Array.from({ length: STACK_IN_MAX_ARRIVALS + 1 }, (_, index) => row(`n${index}`));
        expect(isCalmUpdate(new Set(), many, NOW)).toBe(false);
    });
});
