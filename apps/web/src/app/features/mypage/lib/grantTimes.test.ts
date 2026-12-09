import type { CloudGrantView } from './cloudGrants';
import { grantEndedAt, grantLastUsedText, grantRemainingText } from './grantTimes';

const HOUR = 60 * 60 * 1000;
const NOW = 1_000_000_000_000;
const grant = (patch: Partial<CloudGrantView>) => ({ status: 'active', ...patch }) as CloudGrantView;
const K = 'mypage.cloudManage.keys.value';

describe('grantTimes', () => {
    it('reads the time left in days, then hours, and no expiry', () => {
        expect(grantRemainingText(grant({ expiresAt: NOW + 7 * 24 * HOUR }), NOW)).toEqual({
            key: `${K}.days`,
            count: 7,
        });
        expect(grantRemainingText(grant({ expiresAt: NOW + 2 * HOUR }), NOW)).toEqual({ key: `${K}.hours`, count: 2 });
        expect(grantRemainingText(grant({ expiresAt: NOW + 60_000 }), NOW)).toEqual({ key: `${K}.hours`, count: 1 });
        expect(grantRemainingText(grant({}), NOW)).toEqual({ key: `${K}.noExpiry` });
        expect(grantRemainingText(grant({ expiresAt: NOW - HOUR }), NOW)).toEqual({
            key: 'mypage.cloudManage.keys.status.expired',
        });
    });

    it('reads the last use in days or hours ago, and never', () => {
        expect(grantLastUsedText(grant({ usedAt: NOW - 3 * 24 * HOUR }), NOW)).toEqual({
            key: `${K}.daysAgo`,
            count: 3,
        });
        expect(grantLastUsedText(grant({ usedAt: NOW - 60_000 }), NOW)).toEqual({ key: `${K}.hoursAgo`, count: 1 });
        expect(grantLastUsedText(grant({}), NOW)).toEqual({ key: `${K}.neverUsed` });
    });

    it('ends a revoked key at its revoke time and an expired one at its expiry', () => {
        expect(grantEndedAt(grant({ status: 'revoked', revokedAt: 5 }))).toBe(5);
        expect(grantEndedAt(grant({ status: 'expired', expiresAt: 9 }))).toBe(9);
        expect(grantEndedAt(grant({}))).toBeUndefined();
    });
});
