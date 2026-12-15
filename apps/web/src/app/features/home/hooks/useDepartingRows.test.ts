import { act, renderHook } from '@testing-library/react';

import { useDepartingRows } from './useDepartingRows';

const row = (id: string) => ({ id });
const ids = (rows: { id: string }[]) => rows.map(item => item.id);

const setup = (rows: { id: string }[], scope = 'place:all') =>
    renderHook(({ rows: current, scope: key }) => useDepartingRows(current, key), {
        initialProps: { rows, scope },
    });

describe('useDepartingRows', () => {
    it('keeps a held row in its place while the data drops it before the server answers', () => {
        const [a, b, c] = [row('a'), row('b'), row('c')];
        const { result, rerender } = setup([a, b, c]);

        act(() => result.current.hold(b));
        rerender({ rows: [a, c], scope: 'place:all' });

        expect(ids(result.current.rows)).toEqual(['a', 'b', 'c']);
        expect(result.current.isDeparting('b')).toBe(false);
    });

    it('slides a held row out once departed, and drops it when it has finished leaving', () => {
        const [a, b] = [row('a'), row('b')];
        const { result, rerender } = setup([a, b]);

        act(() => result.current.hold(b));
        rerender({ rows: [a], scope: 'place:all' });
        act(() => result.current.depart('b'));

        expect(result.current.isDeparting('b')).toBe(true);
        expect(ids(result.current.rows)).toEqual(['a', 'b']);

        act(() => result.current.settle('b'));

        expect(ids(result.current.rows)).toEqual(['a']);
        expect(result.current.isDeparting('b')).toBe(false);
    });

    it('keeps a finished row collapsed while the data still lists it, and lets it go once the data drops it', () => {
        const a = row('a');
        const { result, rerender } = setup([a]);

        act(() => result.current.hold(a));
        act(() => result.current.depart('a'));
        act(() => result.current.settle('a'));

        expect(result.current.isDeparting('a')).toBe(true);

        rerender({ rows: [], scope: 'place:all' });

        expect(result.current.isDeparting('a')).toBe(false);
        expect(result.current.rows).toEqual([]);
    });

    it('lets go of a held row whose leave failed', () => {
        const [a, b] = [row('a'), row('b')];
        const { result } = setup([a, b]);

        act(() => result.current.hold(b));
        act(() => result.current.release('b'));
        act(() => result.current.depart('b'));

        expect(result.current.isDeparting('b')).toBe(false);
        expect(ids(result.current.rows)).toEqual(['a', 'b']);
    });

    it('does not carry a departure into another list', () => {
        const [a, b] = [row('a'), row('b')];
        const { result, rerender } = setup([a, b]);

        act(() => result.current.hold(b));
        act(() => result.current.depart('b'));
        rerender({ rows: [a], scope: 'place:group' });

        expect(ids(result.current.rows)).toEqual(['a']);
        expect(result.current.isDeparting('b')).toBe(false);
    });

    it('ignores a settle for a row that is not leaving', () => {
        const { result } = setup([row('a')]);
        const before = result.current.rows;

        act(() => result.current.settle('a'));

        expect(result.current.rows).toBe(before);
    });
});
