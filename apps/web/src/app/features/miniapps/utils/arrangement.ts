export interface MiniAppArrangement {
    order?: string[];
    hidden: string[];
    favoritesOff: boolean;
    favoriteOrder?: string[];
}

export const NOT_ARRANGED: MiniAppArrangement = { hidden: [], favoritesOff: false };

const idsOf = (value: unknown): string[] | undefined =>
    Array.isArray(value)
        ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
        : undefined;

export const normalizeArrangements = (value: unknown): Record<string, MiniAppArrangement> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result: Record<string, MiniAppArrangement> = {};
    for (const [scope, kept] of Object.entries(value)) {
        if (!kept || typeof kept !== 'object' || Array.isArray(kept)) continue;
        const { order, hidden, favoritesOff, favoriteOrder } = kept as Record<string, unknown>;
        result[scope] = {
            order: idsOf(order),
            hidden: idsOf(hidden) ?? [],
            favoritesOff: favoritesOff === true,
            favoriteOrder: idsOf(favoriteOrder),
        };
    }
    return result;
};

export const arrangeIds = (ids: string[], order: string[] | undefined): string[] => {
    if (!order) return ids;
    const known = new Set(ids);
    const placed = new Set(order);
    return [...ids.filter(id => !placed.has(id)), ...order.filter(id => known.has(id))];
};

export const reorderShown = (all: string[], shown: string[]): string[] => {
    const moving = new Set(shown);
    let next = 0;
    return all.map(id => (moving.has(id) ? shown[next++] : id));
};

export const splitHidden = (ids: string[], { order, hidden }: MiniAppArrangement) => {
    const known = new Set(ids);
    const away = new Set(hidden);
    return {
        shown: arrangeIds(ids, order).filter(id => !away.has(id)),
        hidden: hidden.filter(id => known.has(id)),
    };
};

export const hide = (from: MiniAppArrangement, id: string): MiniAppArrangement => ({
    ...from,
    hidden: [id, ...from.hidden.filter(other => other !== id)],
});

export const unhide = (from: MiniAppArrangement, ids: string[], id: string): MiniAppArrangement => ({
    ...from,
    order: [...arrangeIds(ids, from.order).filter(other => other !== id), id],
    hidden: from.hidden.filter(other => other !== id),
});

export const undoHide = (from: MiniAppArrangement, id: string): MiniAppArrangement => ({
    ...from,
    hidden: from.hidden.filter(other => other !== id),
});

export const undoUnhide = (
    from: MiniAppArrangement,
    before: MiniAppArrangement,
    after: MiniAppArrangement,
    id: string
): MiniAppArrangement => {
    const hidden = from.hidden.filter(other => other !== id);
    hidden.splice(before.hidden.indexOf(id), 0, id);
    return { ...from, order: from.order === after.order ? before.order : from.order, hidden };
};

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, index) => id === b[index]);

export const sameArrangement = (ids: string[], a: MiniAppArrangement, b: MiniAppArrangement): boolean => {
    const [left, right] = [splitHidden(ids, a), splitHidden(ids, b)];
    return a.favoritesOff === b.favoritesOff && same(left.shown, right.shown) && same(left.hidden, right.hidden);
};

export const settled = (ids: string[], stored: MiniAppArrangement, draft: MiniAppArrangement): MiniAppArrangement => {
    const keepsOrder = same(splitHidden(ids, { ...draft, order: stored.order }).shown, splitHidden(ids, draft).shown);
    return { ...draft, order: keepsOrder ? stored.order : draft.order };
};
