import { beforeEach, describe, expect, it } from 'vitest';

import { useSavedItemsStore } from './useSavedItemsStore';

const stored = (items: Record<string, unknown>, version: number) =>
    localStorage.setItem('chatic-saved-items', JSON.stringify({ state: { items }, version }));

describe('useSavedItemsStore', () => {
    beforeEach(() => {
        localStorage.clear();
        useSavedItemsStore.setState({ items: {} });
    });

    it("reads an item saved at home under the old 'default' place as the home cloud's", async () => {
        stored({ a: { id: 'a', channelId: 'C1', content: 'hi', ownerName: 'Ada', placeId: 'default', savedAt: 1 } }, 0);

        await useSavedItemsStore.persist.rehydrate();

        const item = useSavedItemsStore.getState().items.a;
        expect(item.cloudId).toBe('default');
        expect(item.placeId).toBeUndefined();
    });

    it('leaves an item saved in a place as it was', async () => {
        stored({ b: { id: 'b', channelId: 'C1', content: 'hi', ownerName: 'Ada', placeId: 'P1', savedAt: 1 } }, 0);

        await useSavedItemsStore.persist.rehydrate();

        expect(useSavedItemsStore.getState().items.b).toMatchObject({ placeId: 'P1' });
        expect(useSavedItemsStore.getState().items.b.cloudId).toBeUndefined();
    });

    it('leaves items already stored in the current version untouched', async () => {
        stored({ c: { id: 'c', channelId: 'C1', content: 'hi', ownerName: 'Ada', placeId: 'default', savedAt: 1 } }, 1);

        await useSavedItemsStore.persist.rehydrate();

        expect(useSavedItemsStore.getState().items.c).toMatchObject({ placeId: 'default' });
        expect(useSavedItemsStore.getState().items.c.cloudId).toBeUndefined();
    });
});
