import type { CloudGrantView } from './cloudGrants';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export interface GrantTimeText {
    key: string;
    count?: number;
}

export const grantRemainingText = (grant: CloudGrantView, now = Date.now()): GrantTimeText => {
    if (grant.expiresAt === undefined) return { key: 'mypage.cloudManage.keys.value.noExpiry' };
    const left = grant.expiresAt - now;
    if (left <= 0) return { key: 'mypage.cloudManage.keys.status.expired' };
    return left > 23 * HOUR
        ? { key: 'mypage.cloudManage.keys.value.days', count: Math.ceil(left / DAY) }
        : { key: 'mypage.cloudManage.keys.value.hours', count: Math.max(1, Math.ceil(left / HOUR)) };
};

export const grantLastUsedText = (grant: CloudGrantView, now = Date.now()): GrantTimeText => {
    if (grant.usedAt === undefined) return { key: 'mypage.cloudManage.keys.value.neverUsed' };
    const ago = now - grant.usedAt;
    return ago >= DAY
        ? { key: 'mypage.cloudManage.keys.value.daysAgo', count: Math.floor(ago / DAY) }
        : { key: 'mypage.cloudManage.keys.value.hoursAgo', count: Math.max(1, Math.floor(ago / HOUR)) };
};

export const grantEndedAt = (grant: CloudGrantView): number | undefined =>
    grant.status === 'revoked' ? grant.revokedAt : grant.status === 'expired' ? grant.expiresAt : undefined;
