import type { PairingListItem } from '@chatic/http';

import {
    currentDeviceFirst,
    deviceNumber,
    relativeTime,
    signedInPairingRows,
    withoutPairedDevices,
} from './deviceRows';

const item = (over: Partial<PairingListItem>): PairingListItem => ({
    pairingId: 'p',
    purpose: 'web',
    client: {},
    target: { type: 'relay' },
    status: 'approved',
    ...over,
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

describe('withoutPairedDevices', () => {
    it('drops a device a sign-in row already stands for, never this device, and keeps the rest', () => {
        const devices = [{ id: 'me', current: true }, { id: 'web-1' }, { id: 'tab' }];
        const rows = [{ deviceId: 'web-1' }, { deviceId: 'me' }, {}];

        expect(withoutPairedDevices(devices, rows).map(device => device.id)).toEqual(['me', 'tab']);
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

describe('deviceNumber', () => {
    it('keeps the first eight characters of a generated id', () => {
        expect(deviceNumber('3f9c1a2b-7d4e-4a10-9b8c-0123456789ab')).toBe('3f9c1a2b');
        expect(deviceNumber('ED1C4B53-0000-4000-8000-000000000000')).toBe('ED1C4B53');
    });

    it('drops the session part after a colon', () => {
        expect(deviceNumber('6a32ee25-7d4e-4a10-9b8c-0123456789ab:xToken_-1')).toBe('6a32ee25');
        expect(deviceNumber('0123456789abcdef:xToken')).toBe('01234567');
    });

    it('keeps a readable or short id whole', () => {
        expect(deviceNumber('virtual-shell-device')).toBe('virtual-shell-device');
        expect(deviceNumber('1000104')).toBe('1000104');
        expect(deviceNumber('web-1')).toBe('web-1');
    });

    it('caps a long readable id and gives nothing for an empty one', () => {
        expect(deviceNumber('a-very-long-readable-device-identifier')).toBe('a-very-long-readable-dev…');
        expect(deviceNumber(':token')).toBe('');
    });
});
