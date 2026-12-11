import { useCallback, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { logger } from '@chatic/logger';
import { runtime, type DomainCloud } from '@chatic/runtime-react';

import { useCloudSessionCatalog } from '../../../hooks/useCloudCatalog';
import { useInvitedClouds } from '../../../hooks/useInvitedClouds';
import {
    joinedCloudsKey,
    signedInAccountId,
    useGuestCloudSaveEnabled,
    useJoinedCloudList,
    useSignedInAccountId,
} from '../../../hooks/useCloudAccess';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

type SaveResult = runtime.session.GuestSaveResult;

const deviceRecordsOf = (clouds: readonly DomainCloud[]): runtime.session.DeviceCloudRecord[] =>
    clouds
        .filter((cloud): cloud is DomainCloud & { id: string } => !!cloud.id)
        .map(cloud => ({ id: cloud.id, name: cloud.name, linkedAccount: cloud.linkedAccount }));

export const useGuestCloudSave = () => {
    const enabled = useGuestCloudSaveEnabled();
    const accountId = useSignedInAccountId();
    const paired = runtime.session.useIsPairedSession();
    const pairedCloudIds = runtime.session.usePairedCloudIds();
    const { auth, cloud } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();
    const { invitedClouds } = useInvitedClouds();
    const { clouds: ownedClouds } = useCloudSessionCatalog();
    const { data: joined, isFetched: joinedFetched } = useJoinedCloudList();
    const skipped = useGuestCloudStore(state => state.skipped);
    const linkable = useGuestCloudStore(state => state.linkable);
    const skip = useGuestCloudStore(state => state.skip);
    const forgetJoin = useGuestCloudStore(state => state.forgetJoin);

    const device = useMemo(() => deviceRecordsOf(invitedClouds), [invitedClouds]);
    const joinedIds = useMemo(
        () => new Set((joined ?? []).map(c => c.id).filter((id): id is string => !!id)),
        [joined]
    );
    const ownedIds = useMemo(
        () => new Set(ownedClouds.map(c => c.id).filter((id): id is string => !!id)),
        [ownedClouds]
    );

    const candidates = useMemo(
        () =>
            enabled && accountId && joinedFetched
                ? runtime.session.guestSaveCandidates({
                      deviceClouds: device,
                      joinedIds,
                      ownedIds,
                      linkable,
                      skipped: new Set(Object.keys(skipped)),
                      paired,
                      qrOpenedIds: new Set(pairedCloudIds),
                  })
                : [],
        [enabled, accountId, joinedFetched, device, joinedIds, ownedIds, linkable, skipped, paired, pairedCloudIds]
    );

    const record = useCallback(
        async (result: SaveResult) => {
            const uid = signedInAccountId();
            if (!uid) return;
            const linked = runtime.session.linkedAccountAfterSave(result, uid);
            if (linked) {
                const existing = await cloud.cacheRead(result.id);
                if (existing) await cloud.cacheWrite({ ...existing, linkedAccount: linked });
            }
            if (result.outcome === 'hidden' || (result.outcome === 'conflict' && !linked)) skip(result.id);
            if (result.outcome !== 'retry') forgetJoin(result.id);
            if (result.outcome === 'saved') {
                await runtime.session.refreshCloudTokens(result.id).catch((error: unknown) => {
                    logger.warn('invite.guest_save_refresh_failed', 'could not renew the saved cloud session', {
                        error,
                        data: { cloudId: result.id },
                    });
                });
            }
        },
        [cloud, skip, forgetJoin]
    );

    const save = useCallback(
        async (ids: readonly string[]): Promise<SaveResult[]> => {
            const results = await runtime.session.saveGuestClouds(ids, id => auth.linkGuest(id), record);
            logger.info('invite.guest_save', 'saved device clouds to the account', {
                data: { outcomes: results.map(r => r.outcome) },
            });
            await queryClient.invalidateQueries({ queryKey: joinedCloudsKey(signedInAccountId()) });
            return results;
        },
        [auth, record, queryClient]
    );

    return { enabled: enabled && !paired, candidates, save, joinedFetched };
};
