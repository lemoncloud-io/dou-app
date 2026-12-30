import {
    arrangeIds,
    hide,
    normalizeArrangements,
    NOT_ARRANGED,
    reorderShown,
    sameArrangement,
    settled,
    splitHidden,
    undoHide,
    undoUnhide,
    unhide,
} from './arrangement';

const IDS = ['a', 'b', 'c', 'd'];

describe('arrangeIds', () => {
    it('keeps the given order until one was chosen', () => {
        expect(arrangeIds(IDS, undefined)).toEqual(IDS);
    });

    it('puts what came later first, and leaves out what is gone', () => {
        expect(arrangeIds(['new', ...IDS], ['d', 'gone', 'c', 'b', 'a'])).toEqual(['new', 'd', 'c', 'b', 'a']);
    });
});

describe('hiding', () => {
    it('puts the latest hidden first and does not count as choosing an order', () => {
        const both = hide(hide(NOT_ARRANGED, 'a'), 'c');

        expect(splitHidden(IDS, both)).toEqual({ shown: ['b', 'd'], hidden: ['c', 'a'] });
        expect(both.order).toBeUndefined();
    });

    it('undone after a drag, comes back to the place it had', () => {
        const hidden = hide(NOT_ARRANGED, 'b');
        const dragged = { ...hidden, order: reorderShown(IDS, ['d', 'a', 'c']) };

        expect(splitHidden(IDS, undoHide(dragged, 'b')).shown).toEqual(['d', 'b', 'a', 'c']);
    });
});

describe('showing one again', () => {
    const before = { ...NOT_ARRANGED, hidden: ['c', 'a'] };
    const after = unhide(before, IDS, 'a');

    it('puts it last', () => {
        expect(splitHidden(IDS, after)).toEqual({ shown: ['b', 'd', 'a'], hidden: ['c'] });
    });

    it('undone, leaves nothing changed', () => {
        expect(undoUnhide(after, before, after, 'a')).toEqual({ ...before, order: undefined });
    });

    it('undone after a drag, keeps the drag', () => {
        const dragged = { ...after, order: reorderShown(after.order as string[], ['d', 'b', 'a']) };

        expect(splitHidden(IDS, undoUnhide(dragged, before, after, 'a'))).toEqual({
            shown: ['d', 'b'],
            hidden: ['c', 'a'],
        });
    });
});

describe('what is saved', () => {
    it('is no change when a mini app was dragged away and back', () => {
        expect(sameArrangement(IDS, NOT_ARRANGED, { ...NOT_ARRANGED, order: IDS })).toBe(true);
        expect(sameArrangement(IDS, NOT_ARRANGED, { ...NOT_ARRANGED, order: ['b', 'a', 'c', 'd'] })).toBe(false);
        expect(sameArrangement(IDS, NOT_ARRANGED, { ...NOT_ARRANGED, favoritesOff: true })).toBe(false);
    });

    it('has no order unless the order differs', () => {
        expect(settled(IDS, NOT_ARRANGED, { ...NOT_ARRANGED, order: IDS, hidden: ['a'] }).order).toBeUndefined();
        expect(settled(IDS, NOT_ARRANGED, { ...NOT_ARRANGED, order: ['d', 'a', 'b', 'c'] }).order).toEqual([
            'd',
            'a',
            'b',
            'c',
        ]);
    });
});

describe('normalizeArrangements', () => {
    it.each([null, 'x', [], { c1: null }, { c1: [] }])('reads %j as nothing arranged', value => {
        expect(normalizeArrangements(value)).toEqual({});
    });

    it('drops what is not an id', () => {
        expect(normalizeArrangements({ c1: { order: ['a', 1, '', 'a'], hidden: 'b', favoritesOff: 'yes' } })).toEqual({
            c1: { order: ['a'], hidden: [], favoritesOff: false, favoriteOrder: undefined },
        });
    });
});
