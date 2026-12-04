import {
    adoptJoinedDeviceClouds,
    classifyLinkGuestError,
    guestSaveCandidates,
    linkedAccountAfterSave,
    mergeJoinedClouds,
    saveGuestClouds,
    summarizeGuestSave,
    type DeviceCloudRecord,
} from './guestCloudSave';

const failure = (status: number, data = '') =>
    Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } });

const device: DeviceCloudRecord[] = [
    { id: 'c1', name: 'One' },
    { id: 'c2', name: 'Two' },
    { id: 'c3', name: 'Three', linkedAccount: { state: 'account', uid: 'A' } },
    { id: 'c4', name: 'Four', linkedAccount: { state: 'other' } },
];

describe('guestSaveCandidates', () => {
    it('offers unsaved device clouds that are not joined or owned, checked unless linkable is false', () => {
        const candidates = guestSaveCandidates({
            deviceClouds: [...device, { id: 'c5' }, { id: 'c6' }],
            joinedIds: new Set(['c2']),
            ownedIds: new Set(['c5']),
            linkable: { c6: false },
        });

        expect(candidates).toEqual([
            { id: 'c1', name: 'One', checked: true },
            { id: 'c6', name: undefined, checked: false },
        ]);
    });

    it('offers nothing in a paired session and leaves out skipped clouds', () => {
        const base = { deviceClouds: device, joinedIds: new Set<string>(), ownedIds: new Set<string>() };
        expect(guestSaveCandidates({ ...base, paired: true })).toEqual([]);
        expect(guestSaveCandidates({ ...base, skipped: new Set(['c1']) }).map(c => c.id)).toEqual(['c2']);
    });
});

describe('saveGuestClouds', () => {
    it('saves one by one and sorts 200, 409, 403, 404 and 5xx', async () => {
        const replies: Record<string, unknown> = {
            c2: failure(409, '409 another account is already linked to the user'),
            c3: failure(403),
            c4: failure(404),
            c5: failure(503),
        };
        const order: string[] = [];
        const linkGuest = jest.fn(async (id: string) => {
            order.push(id);
            if (replies[id]) throw replies[id];
            return { id };
        });

        const results = await saveGuestClouds(['c1', 'c2', 'c3', 'c4', 'c5'], linkGuest);

        expect(order).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
        expect(results.map(r => r.outcome)).toEqual(['saved', 'conflict', 'hidden', 'hidden', 'retry']);
        expect(summarizeGuestSave(results)).toEqual({ total: 5, done: 1, retryIds: ['c5'], allSaved: false });
    });

    it('retries only the clouds that failed on the network, and a repeated 200 is a save', async () => {
        const linkGuest = jest.fn().mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({});
        const first = await saveGuestClouds(['c1'], linkGuest);
        const again = await saveGuestClouds(summarizeGuestSave(first).retryIds, linkGuest);

        expect(first[0].outcome).toBe('retry');
        expect(summarizeGuestSave(again)).toMatchObject({ done: 1, allSaved: true });
    });

    it('records the account after a save and another account after L1, nothing after L2', () => {
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'saved' }, 'A')).toEqual({ state: 'account', uid: 'A' });
        const l1 = failure(409, '409 another account is already linked to the user');
        const l2 = failure(409, '409 account is already a member of the cloud as another user');
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'conflict', error: l1 }, 'A')).toEqual({ state: 'other' });
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'conflict', error: l2 }, 'A')).toBeUndefined();
        expect(classifyLinkGuestError(failure(500))).toBe('retry');
    });
});

describe('mergeJoinedClouds', () => {
    it('shows only device clouds when signed out, and counts the saved ones it hides', () => {
        const merged = mergeJoinedClouds({ server: [{ id: 's1' }], device, accountUid: null });

        expect(merged.rows).toEqual([
            { id: 'c1', name: 'One', kind: 'deviceOnly' },
            { id: 'c2', name: 'Two', kind: 'deviceOnly' },
        ]);
        expect(merged.hiddenSavedCount).toBe(1);
    });

    it('shows only server clouds when the device has none', () => {
        const merged = mergeJoinedClouds({
            server: [
                { id: 's1', name: 'S' },
                { id: 'own', isOwner: true },
            ],
            device: [],
            accountUid: 'A',
        });

        expect(merged.rows).toEqual([{ id: 's1', name: 'S', kind: 'joined' }]);
    });

    it('joins both lists, the server row winning when a cloud is in both', () => {
        const merged = mergeJoinedClouds({
            server: [{ id: 'c1', name: 'One' }, { id: 'c3' }],
            device,
            accountUid: 'A',
        });

        expect(merged.rows).toEqual([
            { id: 'c1', name: 'One', kind: 'joined' },
            { id: 'c3', name: undefined, kind: 'joined' },
            { id: 'c2', name: 'Two', kind: 'deviceOnly' },
        ]);
        expect(merged.hiddenSavedCount).toBe(0);
    });

    it('hides a cloud saved to A from B, a cloud of another account from all, and one A left', () => {
        const asB = mergeJoinedClouds({ server: [], device, accountUid: 'B' });
        const asALeft = mergeJoinedClouds({ server: [], device, accountUid: 'A' });

        expect(asB.rows.map(r => r.id)).toEqual(['c1', 'c2']);
        expect(asALeft.rows.map(r => r.id)).toEqual(['c1', 'c2']);
    });

    it('reads an old record with no account as unsaved, and adopts it when the server lists it', () => {
        expect(adoptJoinedDeviceClouds(device, new Set(['c1', 'c3']), 'A')).toEqual([
            { id: 'c1', name: 'One', linkedAccount: { state: 'account', uid: 'A' } },
        ]);
    });
});
