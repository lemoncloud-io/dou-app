import type { PairingListItem } from '@chatic/http';

import { pairingScope, pairingTargetsOf, type PairingScope } from '../../../utils/pairingScope';

type DeviceKind = 'mobile' | 'desktop' | 'web' | 'cli' | '';

export const deviceKindKey = (kind: DeviceKind | string | undefined): string => {
    switch (kind) {
        case 'mobile':
        case 'desktop':
        case 'web':
        case 'cli':
            return `pairing.devices.kind.${kind}`;
        default:
            return 'pairing.devices.kind.unknown';
    }
};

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
