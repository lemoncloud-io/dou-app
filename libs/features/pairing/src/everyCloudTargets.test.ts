import {
    accountTargets,
    approveTargetOf,
    choosable,
    cloudCounts,
    initialPick,
    isEveryPicked,
    MAX_PAIRING_TARGETS,
    pairingClouds,
    pickButton,
    pickedTargets,
    singleCloudChoices,
    toggleAllPicks,
    togglePick,
} from './everyCloudTargets';

describe('pairingClouds', () => {
    it('lists owned clouds first, then invited ones, once each and without id-less rows', () => {
        const clouds = pairingClouds(
            [{ id: 'a', name: 'Alpha' }, { name: 'no id' }],
            [
                { id: 'a', name: 'Alpha again' },
                { id: 'b', name: 'Beta' },
            ],
            [{ id: 'b' }, { id: 'c' }]
        );

        expect(clouds).toEqual([
            { id: 'a', name: 'Alpha', kind: 'owned' },
            { id: 'b', name: 'Beta', kind: 'invited' },
            { id: 'c', kind: 'invited' },
        ]);
    });
});

describe('accountTargets', () => {
    it('puts the account first and then every cloud, in order', () => {
        const clouds = pairingClouds([{ id: 'a' }], [{ id: 'b' }]);

        expect(accountTargets(clouds)).toEqual([
            { type: 'relay' },
            { type: 'cloud', cloudId: 'a' },
            { type: 'cloud', cloudId: 'b' },
        ]);
    });

    it('is the account alone with no cloud', () => {
        expect(accountTargets([])).toEqual([{ type: 'relay' }]);
    });

    it('never sends more targets than the server takes', () => {
        const clouds = pairingClouds(Array.from({ length: 30 }, (_, i) => ({ id: `c${i}` })));
        const targets = accountTargets(clouds);

        expect(targets).toHaveLength(MAX_PAIRING_TARGETS);
        expect(targets[0]).toEqual({ type: 'relay' });
        expect(targets.at(-1)).toEqual({ type: 'cloud', cloudId: `c${MAX_PAIRING_TARGETS - 2}` });
    });
});

describe('cloudCounts', () => {
    it('counts created and joined clouds apart', () => {
        expect(cloudCounts(pairingClouds([{ id: 'a' }], [{ id: 'b' }, { id: 'c' }, { id: 'd' }]))).toEqual({
            owned: 1,
            invited: 3,
        });
    });
});

describe('singleCloudChoices', () => {
    const clouds = pairingClouds([{ id: 'a' }], [{ id: 'b' }, { id: 'c' }]);

    it('puts the active cloud first', () => {
        expect(singleCloudChoices(clouds, 'c').map(cloud => cloud.id)).toEqual(['c', 'a', 'b']);
    });

    it('keeps the order when the active slot is not one of them', () => {
        expect(singleCloudChoices(clouds, 'default').map(cloud => cloud.id)).toEqual(['a', 'b', 'c']);
        expect(singleCloudChoices(clouds, null).map(cloud => cloud.id)).toEqual(['a', 'b', 'c']);
    });
});

describe('picking clouds', () => {
    const clouds = pairingClouds([{ id: 'a' }, { id: 'b' }], [{ id: 'c' }, { id: 'd' }]);
    const many = pairingClouds(Array.from({ length: 25 }, (_, i) => ({ id: `c${i}` })));
    const ids = (list: ReadonlyArray<{ id: string }>) => list.map(item => item.id);

    it.each([
        ['the active cloud', 'c', ['c']],
        ['nothing when the active slot is not a cloud of the list', 'default', []],
        ['nothing without an active slot', null, []],
    ])('starts with %s checked', (_label, active, expected) => {
        expect(initialPick(clouds, active)).toEqual(expected);
    });

    it('drops refused clouds from the choices and keeps the active one first', () => {
        expect(ids(choosable(clouds, 'c', new Set(['b'])))).toEqual(['c', 'a', 'd']);
    });

    it('toggles one cloud and stops at the limit', () => {
        expect(togglePick(['a'], 'b')).toEqual(['a', 'b']);
        expect(togglePick(['a', 'b'], 'a')).toEqual(['b']);
        const full = ids(many).slice(0, MAX_PAIRING_TARGETS);
        expect(togglePick(full, 'c24')).toEqual(full);
        expect(togglePick(full, 'c0')).toHaveLength(MAX_PAIRING_TARGETS - 1);
    });

    it('selects all, then clears all', () => {
        expect(toggleAllPicks(clouds, ['a'])).toEqual(['a', 'b', 'c', 'd']);
        expect(isEveryPicked(clouds, ['a', 'b', 'c', 'd'])).toBe(true);
        expect(toggleAllPicks(clouds, ['a', 'b', 'c', 'd'])).toEqual([]);
        expect(toggleAllPicks([], [])).toEqual([]);
    });

    it('selects at most 20 when there are more', () => {
        const picked = toggleAllPicks(many, []);
        expect(picked).toHaveLength(MAX_PAIRING_TARGETS);
        expect(isEveryPicked(many, picked)).toBe(true);
    });

    it.each([
        ['none', [], { kind: 'none' }],
        ['one', ['b'], { kind: 'one', cloud: { id: 'b', kind: 'owned' } }],
        ['many', ['a', 'd'], { kind: 'many', count: 2 }],
    ])('names the button for %s picked', (_label, picked, expected) => {
        expect(pickButton(clouds, picked)).toEqual(expected);
    });

    it.each([
        ['one cloud as an object', ['b'], 'c', { type: 'cloud', cloudId: 'b' }],
        [
            'several clouds as an array, the active one first, then screen order',
            ['d', 'a', 'c'],
            'c',
            [
                { type: 'cloud', cloudId: 'c' },
                { type: 'cloud', cloudId: 'a' },
                { type: 'cloud', cloudId: 'd' },
            ],
        ],
        [
            'several clouds in screen order when the active one is not picked',
            ['d', 'b'],
            'c',
            [
                { type: 'cloud', cloudId: 'b' },
                { type: 'cloud', cloudId: 'd' },
            ],
        ],
    ])('sends %s', (_label, picked, active, expected) => {
        expect(approveTargetOf(pickedTargets(choosable(clouds, active, new Set()), picked))).toEqual(expected);
    });

    it('never sends more than the limit', () => {
        const all = ids(many);
        expect(pickedTargets(many, all)).toHaveLength(MAX_PAIRING_TARGETS);
    });
});
