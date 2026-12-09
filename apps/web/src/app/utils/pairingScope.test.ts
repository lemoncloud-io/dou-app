import { pairingScope, pairingScopeLabel, pairingTargetsOf } from './pairingScope';

describe('pairingScope', () => {
    it('reads an approval of the account alone as the account', () => {
        expect(pairingScope({ target: { type: 'relay' } })).toEqual({ kind: 'account' });
        expect(pairingScope({ target: { type: 'relay' }, targets: [{ type: 'relay' }] })).toEqual({ kind: 'account' });
    });

    it('reads the account with its clouds as every cloud', () => {
        expect(
            pairingScope({
                target: { type: 'relay' },
                targets: [{ type: 'relay' }, { type: 'cloud', cloudId: 'a' }],
            })
        ).toEqual({ kind: 'allClouds' });
    });

    it('reads a cloud approval as that cloud', () => {
        expect(pairingScope({ target: { type: 'cloud', cloudId: 'a' } })).toEqual({ kind: 'cloud', cloudId: 'a' });
    });

    it('falls back to the single target when the server sent no list', () => {
        expect(pairingTargetsOf({ target: { type: 'cloud', cloudId: 'a' }, targets: [] })).toEqual([
            { type: 'cloud', cloudId: 'a' },
        ]);
    });
});

describe('pairingScopeLabel', () => {
    const t = (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key);
    const name = (id: string) => `name-${id}`;

    it.each([
        [{ kind: 'account' as const }, 'pairing.scope.account'],
        [{ kind: 'allClouds' as const }, 'pairing.scope.allClouds'],
        [{ kind: 'cloud' as const, cloudId: 'a' }, 'pairing.scope.cloudOnly:{"cloud":"name-a"}'],
    ])('%j → %s', (scope, label) => {
        expect(pairingScopeLabel(scope, t, name)).toBe(label);
    });
});
