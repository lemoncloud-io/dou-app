import { useLayoutEffect, type RefObject } from 'react';

const newestHeights = new WeakMap<Element, number>();

const naturalHeight = (row: HTMLElement): number =>
    row.style.display === 'grid' && row.firstElementChild ? row.firstElementChild.scrollHeight : row.offsetHeight;

export const useNewestRowHeight = (rowRef: RefObject<HTMLElement | null>, newest: boolean): void => {
    useLayoutEffect(() => {
        const row = rowRef.current;
        if (row && newest) newestHeights.set(row, naturalHeight(row));
    });
};

export const heightGivenUpBy = (previous: Element | null): number => {
    const before = previous && newestHeights.get(previous);
    return before ? Math.max(0, before - naturalHeight(previous as HTMLElement)) : 0;
};
