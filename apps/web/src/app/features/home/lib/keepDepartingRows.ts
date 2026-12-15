export interface Departure<T> {
    row: T;
    index: number;
}

export const keepDepartingRows = <T extends { id: string }>(
    current: readonly T[],
    departing: ReadonlyMap<string, Departure<T>>
): T[] => {
    const result = [...current];
    if (departing.size === 0) return result;
    const shown = new Set(current.map(row => row.id));
    const held = [...departing.values()]
        .filter(departure => !shown.has(departure.row.id))
        .sort((left, right) => left.index - right.index);
    for (const departure of held) result.splice(Math.min(departure.index, result.length), 0, departure.row);
    return result;
};
