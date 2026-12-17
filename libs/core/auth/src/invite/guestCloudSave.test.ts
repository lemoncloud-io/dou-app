import {
    adoptJoinedDeviceClouds,
    classifyLinkGuestError,
    guestSaveCandidates,
    guestSaveConflictOf,
    hiddenCloudAccess,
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
    it('D1 D6: offers unsaved device clouds that are not joined or owned, checked unless linkable is false', () => {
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

    it('D5 L3: offers nothing in a paired session and leaves out skipped clouds', () => {
        const base = { deviceClouds: device, joinedIds: new Set<string>(), ownedIds: new Set<string>() };
        expect(guestSaveCandidates({ ...base, paired: true })).toEqual([]);
        expect(guestSaveCandidates({ ...base, skipped: new Set(['c1']) }).map(c => c.id)).toEqual(['c2']);
    });
});

describe('saveGuestClouds', () => {
    it('B6 D5 L1: saves one by one and sorts 200, 409, 403, 404 and 5xx', async () => {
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

    it('B8 D2 L4: retries only the clouds that failed on the network, and a repeated 200 is a save', async () => {
        const linkGuest = jest.fn().mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({});
        const first = await saveGuestClouds(['c1'], linkGuest);
        const again = await saveGuestClouds(summarizeGuestSave(first).retryIds, linkGuest);

        expect(first[0].outcome).toBe('retry');
        expect(summarizeGuestSave(again)).toMatchObject({ done: 1, allSaved: true });
    });

    it('B1 B6 B7: records the account after a save and another account after L1, nothing after L2', () => {
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'saved' }, 'A')).toEqual({ state: 'account', uid: 'A' });
        const l1 = failure(409, '409 another account is already linked to the user');
        const l2 = failure(409, '409 account is already a member of the cloud as another user');
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'conflict', error: l1 }, 'A')).toEqual({ state: 'other' });
        expect(linkedAccountAfterSave({ id: 'c1', outcome: 'conflict', error: l2 }, 'A')).toBeUndefined();
        expect(classifyLinkGuestError(failure(500))).toBe('retry');
    });
});

describe('mergeJoinedClouds', () => {
    it('C2 E1 E7 L7: shows only device clouds when signed out, and counts the saved ones it hides', () => {
        const merged = mergeJoinedClouds({ server: [{ id: 's1' }], device, accountUid: null });

        expect(merged.rows).toEqual([
            { id: 'c1', name: 'One', kind: 'deviceOnly' },
            { id: 'c2', name: 'Two', kind: 'deviceOnly' },
        ]);
        expect(merged.hiddenSavedCount).toBe(1);
    });

    it('leaves out a device cloud the account owns, whether the server marks it owner or the caller lists it', () => {
        const unlinked: DeviceCloudRecord[] = [{ id: 'own' }, { id: 'mine' }, { id: 'free' }];
        const merged = mergeJoinedClouds({
            server: [{ id: 'own', isOwner: true }],
            device: unlinked,
            accountUid: 'A',
            ownedIds: new Set(['mine']),
        });

        expect(merged.rows).toEqual([{ id: 'free', name: undefined, kind: 'deviceOnly' }]);
    });

    it('E12: shows only server clouds when the device has none', () => {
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

    it('E2 C3: joins both lists, the server row winning when a cloud is in both', () => {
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

    it('E8 E10 L8 L9: hides a cloud saved to A from B, a cloud of another account from all, and one A left', () => {
        const asB = mergeJoinedClouds({ server: [], device, accountUid: 'B' });
        const asALeft = mergeJoinedClouds({ server: [], device, accountUid: 'A' });

        expect(asB.rows.map(r => r.id)).toEqual(['c1', 'c2']);
        expect(asALeft.rows.map(r => r.id)).toEqual(['c1', 'c2']);
    });

    it('E13 E14: reads an old record with no account as unsaved, and adopts it when the server lists it', () => {
        expect(adoptJoinedDeviceClouds(device, new Set(['c1', 'c3']), 'A')).toEqual([
            { id: 'c1', name: 'One', linkedAccount: { state: 'account', uid: 'A' } },
        ]);
    });
});

describe('scenarios', () => {
    const none = new Set<string>();

    it('D4: offers nothing when every device cloud is saved or joined', () => {
        const candidates = guestSaveCandidates({
            deviceClouds: [{ id: 'c1' }, { id: 'c3', linkedAccount: { state: 'account', uid: 'A' } }],
            joinedIds: new Set(['c1']),
            ownedIds: none,
        });
        expect(candidates).toEqual([]);
    });

    it('D7 G3 L10: never offers a cloud opened by QR and lists it as the only one open', () => {
        const qrOpenedIds = new Set(['q1']);
        const deviceClouds = [{ id: 'q1', name: 'QR' }, { id: 'c1' }];

        expect(
            guestSaveCandidates({ deviceClouds, joinedIds: none, ownedIds: none, qrOpenedIds }).map(c => c.id)
        ).toEqual(['c1']);
        for (const accountUid of [null, 'A', 'B']) {
            const merged = mergeJoinedClouds({ server: [], device: deviceClouds, accountUid, qrOpenedIds });
            expect(merged.rows.find(row => row.id === 'q1')).toEqual({ id: 'q1', name: 'QR', kind: 'qrOpened' });
        }
    });

    it('D8: saves only the clouds left checked', async () => {
        const linkGuest = jest.fn().mockResolvedValue({});
        const checked = guestSaveCandidates({ deviceClouds: device, joinedIds: none, ownedIds: none })
            .filter(c => c.id !== 'c2')
            .map(c => c.id);

        await saveGuestClouds(checked, linkGuest);

        expect(linkGuest.mock.calls.map(([id]) => id)).toEqual(['c1']);
    });

    it('B7 L2: tells the two 409 causes apart and keeps only the account row for L2', () => {
        const l1 = failure(409, '409 another account is already linked to the user');
        const l2 = failure(409, '409 account is already a member of the cloud as another user');

        expect(guestSaveConflictOf(l1)).toBe('anotherAccount');
        expect(guestSaveConflictOf(l2)).toBe('memberAsAnotherUser');
        expect(guestSaveConflictOf(failure(409))).toBe('unknown');

        const merged = mergeJoinedClouds({ server: [{ id: 'c1', name: 'One' }], device, accountUid: 'A' });
        expect(merged.rows.filter(row => row.id === 'c1')).toEqual([{ id: 'c1', name: 'One', kind: 'joined' }]);
    });

    it('E9: shows the clouds saved to A again when A signs back in', () => {
        const merged = mergeJoinedClouds({ server: [{ id: 'c3', name: 'Three' }], device, accountUid: 'A' });
        expect(merged.rows.map(row => [row.id, row.kind])).toContainEqual(['c3', 'joined']);
    });

    it('E11 K6: adds no line after logout when nothing was saved', () => {
        const unsaved = device.filter(cloud => !cloud.linkedAccount);
        expect(mergeJoinedClouds({ server: [], device: unsaved, accountUid: null }).hiddenSavedCount).toBe(0);
        const onlySaved = device.filter(cloud => cloud.linkedAccount?.state === 'account');
        expect(mergeJoinedClouds({ server: [], device: onlySaved, accountUid: null }).rows).toEqual([]);
    });

    it('F4 J2: a link into a hidden cloud asks to sign in when signed out and names nothing under another account', () => {
        const savedToA = device[2];

        expect(hiddenCloudAccess(savedToA, null)).toBe('signIn');
        expect(hiddenCloudAccess(savedToA, 'A')).toBe('open');
        expect(hiddenCloudAccess(savedToA, 'B')).toBe('otherAccount');
        expect(hiddenCloudAccess(device[3], 'A')).toBe('otherAccount');
        expect(hiddenCloudAccess(device[0], null)).toBe('open');
        expect(hiddenCloudAccess(null, 'B')).toBe('open');
    });
});
