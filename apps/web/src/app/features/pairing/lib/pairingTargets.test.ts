import { accountTargets, cloudCounts, MAX_PAIRING_TARGETS, pairingClouds, singleCloudChoices } from './pairingTargets';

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
