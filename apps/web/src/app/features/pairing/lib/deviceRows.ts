import type { PairingListItem } from '@chatic/http';

import { pairingScope, pairingTargetsOf, type PairingScope } from '../../../utils/pairingScope';

export interface SignedInPairingRow extends PairingListItem {
    scope: PairingScope;
    since?: number;
    waiting: boolean;
}

export const signedInPairingRows = (list: readonly PairingListItem[]): SignedInPairingRow[] =>
    list
        .filter(item => item.status === 'approved')
        .map(item => ({
            ...item,
            scope: pairingScope(item),
            since: item.claimedAt ?? item.approvedAt,
            waiting: !item.claimedAt && pairingTargetsOf(item).some(target => target.type === 'relay'),
        }))
        .sort((a, b) => (b.since ?? 0) - (a.since ?? 0));

export const withoutPairedDevices = <T extends { id: string; current?: boolean }>(
    devices: readonly T[],
    rows: readonly { deviceId?: string }[]
): T[] => {
    const paired = new Set(rows.map(row => row.deviceId).filter(Boolean));
    return devices.filter(device => device.current || !paired.has(device.id));
};

export const currentDeviceFirst = <T extends { current?: boolean }>(list: readonly T[]): T[] => [
    ...list.filter(device => device.current),
    ...list.filter(device => !device.current),
];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const relativeTime = (at: number, now: number, locale: string): string => {
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const ago = Math.max(0, now - at);
    if (ago < MINUTE) return format.format(0, 'second');
    if (ago < HOUR) return format.format(-Math.floor(ago / MINUTE), 'minute');
    if (ago < DAY) return format.format(-Math.floor(ago / HOUR), 'hour');
    return format.format(-Math.floor(ago / DAY), 'day');
};
