import type { PairingListItem } from '@chatic/http';

import { currentDeviceFirst, deviceKindKey, relativeTime, signedInPairingRows } from './deviceRows';

const item = (over: Partial<PairingListItem>): PairingListItem => ({
    pairingId: 'p',
    purpose: 'web',
    client: {},
    target: { type: 'relay' },
    status: 'approved',
    ...over,
});

describe('deviceKindKey', () => {
    it.each([
        ['mobile', 'pairing.devices.kind.mobile'],
        ['web', 'pairing.devices.kind.web'],
        ['', 'pairing.devices.kind.unknown'],
        [undefined, 'pairing.devices.kind.unknown'],
    ])('%j → %s', (kind, key) => {
        expect(deviceKindKey(kind)).toBe(key);
    });
});

describe('signedInPairingRows', () => {
    it('keeps standing approvals only, the latest sign-in first', () => {
        const rows = signedInPairingRows([
            item({ pairingId: 'old', approvedAt: 1, claimedAt: 2 }),
            item({ pairingId: 'revoked', status: 'revoked', approvedAt: 9, claimedAt: 9 }),
            item({ pairingId: 'new', approvedAt: 5, claimedAt: 6 }),
        ]);

        expect(rows.map(row => [row.pairingId, row.since])).toEqual([
            ['new', 6],
            ['old', 2],
        ]);
    });

    it('marks an account approval no device signed in with yet as waiting, never a cloud one', () => {
        const rows = signedInPairingRows([
            item({ pairingId: 'relay', approvedAt: 3 }),
            item({
                pairingId: 'relay-and-clouds',
                approvedAt: 2,
                targets: [{ type: 'relay' }, { type: 'cloud', cloudId: 'a' }],
            }),
            item({ pairingId: 'cloud', approvedAt: 1, target: { type: 'cloud', cloudId: 'a' } }),
        ]);

        expect(rows.map(row => [row.pairingId, row.waiting])).toEqual([
            ['relay', true],
            ['relay-and-clouds', true],
            ['cloud', false],
        ]);
    });

    it('names what each sign-in may use', () => {
        const rows = signedInPairingRows([
            item({ pairingId: 'account', claimedAt: 3 }),
            item({
                pairingId: 'all',
                claimedAt: 2,
                targets: [{ type: 'relay' }, { type: 'cloud', cloudId: 'a' }],
            }),
            item({ pairingId: 'one', approvedAt: 1, target: { type: 'cloud', cloudId: 'a' } }),
        ]);

        expect(rows.map(row => row.scope)).toEqual([
            { kind: 'account' },
            { kind: 'allClouds' },
            { kind: 'cloud', cloudId: 'a' },
        ]);
    });
});

describe('currentDeviceFirst', () => {
    it('moves this device to the top and keeps the rest in order', () => {
        expect(currentDeviceFirst([{ id: 'a' }, { id: 'b', current: true }, { id: 'c' }])).toEqual([
            { id: 'b', current: true },
            { id: 'a' },
            { id: 'c' },
        ]);
    });
});

describe('relativeTime', () => {
    const now = Date.UTC(2026, 11, 8, 12);

    it.each([
        [now - 10_000, 'now'],
        [now - 5 * 60_000, '5 minutes ago'],
        [now - 3 * 3_600_000, '3 hours ago'],
        [now - 26 * 3_600_000, 'yesterday'],
        [now - 3 * 86_400_000, '3 days ago'],
        [now + 60_000, 'now'],
    ])('%d → %s', (at, text) => {
        expect(relativeTime(at, now, 'en')).toBe(text);
    });

    it('speaks Korean in Korean', () => {
        expect(relativeTime(now - 3 * 86_400_000, now, 'ko')).toBe('3일 전');
        expect(relativeTime(now - 26 * 3_600_000, now, 'ko')).toBe('어제');
    });
});
