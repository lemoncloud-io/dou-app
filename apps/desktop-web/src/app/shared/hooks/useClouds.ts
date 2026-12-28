import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime, isRelayCloud, RELAY_CLOUD_ID } from '@chatic/runtime-react';
import type { DomainCloud } from '@chatic/runtime-react';

import { useCloudSessionCatalog } from './useCloudCatalog';

import { useJoinedCloudsStore } from '../stores';
import { useServerJoinedCloudsStore } from '../stores/useServerJoinedCloudsStore';

export interface RailCloud {
    id: string;
    name?: string;
    status?: string;
    kind: 'home' | 'owned' | 'invited';
    deviceOnly?: boolean;
    qrOpened?: boolean;
}

export const isLapsedCloud = (cloud: Pick<RailCloud, 'status'>): boolean =>
    cloud.status === 'suspended' || cloud.status === 'expired';

export const isExpiredCloud = (cloud: Pick<RailCloud, 'status'>): boolean => cloud.status === 'expired';

export const canCreatePlace = (
    clouds: readonly RailCloud[],
    activeCloudId: string | null,
    role: { isGuest: boolean; isCloudActive: boolean; canManage: boolean }
): boolean => {
    if (role.isGuest || !role.isCloudActive || !role.canManage || !activeCloudId) return false;
    const active = clouds.find(cloud => cloud.id === activeCloudId);
    return active?.kind === 'owned' && !isLapsedCloud(active);
};

export const canCreateChannel = (
    clouds: readonly RailCloud[],
    activeCloudId: string | null,
    isCloudOwner: boolean
): boolean => {
    if (!activeCloudId || isRelayCloud(activeCloudId)) return false;
    return isCloudOwner || clouds.some(cloud => cloud.id === activeCloudId && cloud.kind === 'owned');
};

export const useClouds = () => {
    const { t } = useTranslation();
    const { clouds: rawClouds, isFetchingClouds, isCloudsError, refetchClouds } = useCloudSessionCatalog();
    const { cloud: cloudRepository } = runtime.data.useRuntimeRepositories();
    const allJoinedClouds = useJoinedCloudsStore(s => s.joinedClouds);
    const session = runtime.session.useGlobalSession();
    const acceptorId = runtime.data.getAcceptorId();
    const serverJoined = useServerJoinedCloudsStore(s => s.list);
    const serverAccountId = useServerJoinedCloudsStore(s => s.accountId);
    const pairedCloudIds = runtime.session.usePairedCloudIds();
    const [allCachedClouds, setCachedClouds] = useState<DomainCloud[]>([]);
    const activeCloudId =
        session.cloud.cloudId || (!isFetchingClouds && rawClouds.length === 0 ? RELAY_CLOUD_ID : null);

    useEffect(() => cloudRepository.observeList(result => setCachedClouds(result?.list ?? [])), [cloudRepository]);

    const joinedClouds = useMemo(
        () =>
            Object.fromEntries(
                Object.entries(allJoinedClouds).filter(([, j]) => !!acceptorId && j.ownerUid === acceptorId)
            ),
        [allJoinedClouds, acceptorId]
    );
    const cachedClouds = useMemo(
        () => allCachedClouds.filter(c => c.cloudType !== 'invited' || runtime.data.isAcceptedBy(c, acceptorId)),
        [allCachedClouds, acceptorId]
    );

    const clouds = useMemo<RailCloud[]>(() => {
        const byId = new Map<string, RailCloud>();
        const joinedName = (id: string) => joinedClouds[id]?.name;
        const invitedTile = (id: string, name?: string): RailCloud => ({
            id,
            name: name ?? joinedName(id),
            status: 'active',
            kind: 'invited',
        });

        const cachedName = (id: string) => cachedClouds.find(cached => cached.id === id)?.name || undefined;

        for (const c of rawClouds) {
            if (c.id && !isRelayCloud(c.id)) {
                const name = cachedName(c.id) ?? c.name ?? joinedName(c.id);
                byId.set(c.id, { id: c.id, name, status: c.status as string | undefined, kind: 'owned' });
            }
        }
        for (const c of cachedClouds) {
            if (c.cloudType === 'invited' && c.id && !isRelayCloud(c.id) && !byId.has(c.id)) {
                byId.set(c.id, invitedTile(c.id, c.name));
            }
        }
        for (const j of Object.values(joinedClouds)) {
            if (!isRelayCloud(j.id) && !byId.has(j.id)) byId.set(j.id, invitedTile(j.id, j.name));
        }
        if (serverJoined) {
            const qrOpenedIds = new Set(pairedCloudIds);
            const merged = runtime.session.mergeJoinedClouds({
                qrOpenedIds,
                server: serverJoined.filter(c => !byId.has(c.id) || byId.get(c.id)?.kind === 'invited'),
                device: [...byId.values()]
                    .filter(c => c.kind === 'invited')
                    .map(c => ({
                        id: c.id,
                        name: c.name,
                        linkedAccount: cachedClouds.find(cached => cached.id === c.id)?.linkedAccount,
                    })),
                accountUid: serverAccountId,
            });
            const kept = new Map(merged.rows.map(row => [row.id, row]));
            for (const [id, tile] of byId) {
                if (tile.kind !== 'invited' || id === activeCloudId) continue;
                const row = kept.get(id);
                if (!row) byId.delete(id);
                else if (row.kind === 'deviceOnly') byId.set(id, { ...tile, deviceOnly: true });
            }
            for (const row of merged.rows) {
                if (!byId.has(row.id)) byId.set(row.id, invitedTile(row.id, row.name));
            }
            for (const [id, tile] of byId) {
                if (qrOpenedIds.has(id)) byId.set(id, { ...tile, qrOpened: true, deviceOnly: false });
            }
        }
        if (activeCloudId && !isRelayCloud(activeCloudId) && !byId.has(activeCloudId)) {
            byId.set(activeCloudId, invitedTile(activeCloudId));
        }
        const home: RailCloud = { id: RELAY_CLOUD_ID, name: t('cloud.home'), status: 'active', kind: 'home' };
        return [home, ...byId.values()];
    }, [rawClouds, cachedClouds, joinedClouds, activeCloudId, serverJoined, serverAccountId, pairedCloudIds, t]);

    const ownedAlsoInvitedIds = useMemo(() => {
        const ownedIds = new Set(rawClouds.map(c => c.id).filter((id): id is string => !!id && !isRelayCloud(id)));
        return cachedClouds
            .filter(c => c.cloudType === 'invited' && !!c.id && ownedIds.has(c.id))
            .map(c => c.id as string);
    }, [rawClouds, cachedClouds]);

    return { clouds, activeCloudId, isFetchingClouds, isCloudsError, refetchClouds, ownedAlsoInvitedIds };
};
