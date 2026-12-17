import { useMemo } from 'react';

import { runtime, type DomainCloud } from '@chatic/runtime-react';

import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import { useGuestCloudSaveEnabled, useJoinedCloudList, useSignedInAccountId } from '../../../hooks/useCloudAccess';

export interface JoinedCloudListRow {
    cloud: DomainCloud;
    deviceOnly: boolean;
}

export interface JoinedCloudRows {
    rows: JoinedCloudListRow[];
    hiddenSavedCount: number;
}

export const useJoinedCloudRows = (
    deviceClouds: readonly DomainCloud[],
    excludeIds: ReadonlySet<string>
): JoinedCloudRows | null => {
    const enabled = useGuestCloudSaveEnabled();
    const accountId = useSignedInAccountId();
    const { data: server } = useJoinedCloudList();

    return useMemo(() => {
        if (!enabled) return null;
        const byId = new Map(deviceClouds.filter(c => !!c.id).map(c => [c.id as string, c]));
        const merged = runtime.session.mergeJoinedClouds({
            server: (server ?? [])
                .filter((c): c is typeof c & { id: string } => !!c.id && !excludeIds.has(c.id))
                .map(c => ({ id: c.id, name: c.name, isOwner: c.isOwner })),
            device: [...byId.values()].map(c => ({ id: c.id as string, name: c.name, linkedAccount: c.linkedAccount })),
            accountUid: accountId,
            ownedIds: accountId ? excludeIds : undefined,
        });
        return {
            hiddenSavedCount: merged.hiddenSavedCount,
            rows: merged.rows.map(row => ({
                deviceOnly: row.kind === 'deviceOnly',
                cloud: byId.get(row.id) ?? ({ id: row.id, cid: row.id, name: row.name } as DomainCloud),
            })),
        };
    }, [enabled, accountId, server, deviceClouds, excludeIds]);
};

const NO_EXCLUDED_IDS: ReadonlySet<string> = new Set();

export const useDeviceOnlyCloudCount = (): number => {
    const { invitedClouds } = useInvitedClouds();
    const merged = useJoinedCloudRows(invitedClouds, NO_EXCLUDED_IDS);
    return merged?.rows.filter(row => row.deviceOnly).length ?? 0;
};
