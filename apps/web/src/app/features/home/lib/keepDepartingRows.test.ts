import { keepDepartingRows, type Departure } from './keepDepartingRows';

const row = (id: string) => ({ id });
const leaving = (id: string, index: number): [string, Departure<{ id: string }>] => [id, { row: row(id), index }];

describe('keepDepartingRows', () => {
    it('returns the list as it is when nothing is leaving', () => {
        const current = [row('a'), row('b')];

        expect(keepDepartingRows(current, new Map())).toEqual(current);
    });

    it('holds a row the data already dropped at the place it was drawn', () => {
        const kept = keepDepartingRows([row('a'), row('c')], new Map([leaving('b', 1)]));

        expect(kept.map(item => item.id)).toEqual(['a', 'b', 'c']);
    });

    it('does not draw a leaving row twice while the data still has it', () => {
        const kept = keepDepartingRows([row('a'), row('b')], new Map([leaving('b', 1)]));

        expect(kept.map(item => item.id)).toEqual(['a', 'b']);
    });

    it('puts back several leaving rows in their own places', () => {
        const kept = keepDepartingRows(
            [row('b'), row('d')],
            new Map([leaving('e', 4), leaving('a', 0), leaving('c', 2)])
        );

        expect(kept.map(item => item.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('puts a row past the end of a shorter list at the end', () => {
        const kept = keepDepartingRows([row('a')], new Map([leaving('z', 7)]));

        expect(kept.map(item => item.id)).toEqual(['a', 'z']);
    });
});
