import { holdCloudName, isCloudNameHeld, resolveCloudName } from './cloudNameHold';

const NOW = 1_800_000_000_000;

beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(NOW));
afterEach(() => jest.restoreAllMocks());

const nameOf = (id: string, listReadAt: number, cachedName: string | undefined = 'Cached') =>
    resolveCloudName({ id, cachedName, listedName: 'Listed', listReadAt });

describe('resolveCloudName', () => {
    it('takes the listed name over a cached one', () => {
        expect(nameOf('a', NOW)).toBe('Listed');
    });

    it('takes the cached name while the list has none', () => {
        expect(resolveCloudName({ id: 'a', cachedName: 'Cached', listReadAt: 0 })).toBe('Cached');
    });

    it('keeps the cached name while a rename is being saved, and yields when the save fails', () => {
        const release = holdCloudName('b');
        expect(nameOf('b', NOW + 60_000)).toBe('Cached');
        release();
        expect(nameOf('b', NOW)).toBe('Listed');
    });

    it('keeps a saved name against a list read right after the save, and yields to a later read', () => {
        holdCloudName('c')('Saved');
        expect(nameOf('c', NOW + 900)).toBe('Saved');
        expect(nameOf('c', NOW + 5_000)).toBe('Listed');
    });

    it('knows the saved name before the cache has been read', () => {
        holdCloudName('d')('Saved');
        expect(resolveCloudName({ id: 'd', listedName: 'Listed', listReadAt: NOW })).toBe('Saved');
    });

    it('goes back to the save before when the next one fails', () => {
        holdCloudName('e')('Saved');
        holdCloudName('e')();
        expect(isCloudNameHeld('e', NOW + 900)).toBe(true);
        expect(isCloudNameHeld('e', NOW + 5_000)).toBe(false);
    });

    it('holds until the last of two overlapping saves settles, and no longer', () => {
        const first = holdCloudName('f');
        const second = holdCloudName('f');
        first('Saved');
        expect(isCloudNameHeld('f', NOW + 60_000)).toBe(true);
        second();
        expect(isCloudNameHeld('f', NOW + 60_000)).toBe(false);
    });
});
