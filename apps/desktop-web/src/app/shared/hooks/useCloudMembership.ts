import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQueryClient } from '@tanstack/react-query';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { toast } from '@chatic/design-system-primitives';

import { useJoinedCloudsStore, useSelectedChannelStore } from '../stores';
import { useServerJoinedCloudsStore } from '../stores/useServerJoinedCloudsStore';
import { classifyWireError, extractErrorMessage } from '../utils';

export type CloudLeaveStatus = 'leaved' | 'banned';

const ENDED_MEMBERSHIP = /\bmember (leaved|banned)\b(?! \(owner only\))/;

export const endedMembershipOf = (error: unknown): CloudLeaveStatus | null => {
    const match = ENDED_MEMBERSHIP.exec(extractErrorMessage(error));
    return match ? (match[1] as CloudLeaveStatus) : null;
};

export const membershipCauseKey = (error: unknown): string => {
    const text = extractErrorMessage(error);
    if (/not the open cloud/.test(text)) return 'cloud.membership.cause.otherCloud';
    if (/leave not finished/.test(text)) return 'cloud.membership.cause.unfinished';
    if (/relay not confirmed/.test(text)) return 'cloud.membership.cause.notConfirmed';
    if (/owner can not leave/.test(text)) return 'cloud.membership.cause.owner';
    if (/not owner of cloud/.test(text)) return 'cloud.membership.cause.notOwner';
    if (/\bmember leaved\b/.test(text)) return 'cloud.membership.cause.leftByThemselves';
    const kind = classifyWireError(text);
    if (kind === 'notFound' || /not supported/.test(text)) return 'cloud.membership.cause.unsupported';
    return kind === 'network' ? 'cloud.membership.cause.network' : 'cloud.membership.cause.other';
};

const openCloudId = (): string | null => runtime.session.getGlobalSessionContext().cloud.cloudId ?? null;

const ENDED_QUIET_MS = 30_000;
const endingClouds = new Set<string>();
const endedAt = new Map<string, number>();

export const resetEndedCloudMemberships = (): void => {
    endingClouds.clear();
    endedAt.clear();
};

export const useEndCloudMembership = () => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const removeJoinedCloud = useJoinedCloudsStore(s => s.removeJoinedCloud);
    const dropServerJoinedCloud = useServerJoinedCloudsStore(s => s.dropCloud);
    const { cloud: cloudRepository } = runtime.data.useRuntimeRepositories();
    const { logoutCloudSession } = runtime.session.useLogoutCloudSession();

    return useCallback(
        async (cloudId: string, status: CloudLeaveStatus): Promise<void> => {
            if (endingClouds.has(cloudId) || Date.now() - (endedAt.get(cloudId) ?? 0) < ENDED_QUIET_MS) return;
            endingClouds.add(cloudId);
            try {
                removeJoinedCloud(cloudId);
                dropServerJoinedCloud(cloudId);
                void queryClient.invalidateQueries({ queryKey: ['clouds', 'joined'] });
                void cloudRepository.cacheDelete(cloudId).catch(() => undefined);
                if (openCloudId() === cloudId) {
                    useSelectedChannelStore.getState().clearChannel();
                    await logoutCloudSession();
                }
                endedAt.set(cloudId, Date.now());
                toast({
                    description: t(
                        status === 'banned' ? 'cloud.membership.ended.banned' : 'cloud.membership.ended.leaved'
                    ),
                });
            } catch (error) {
                logger.warn('SESSION', '[useEndCloudMembership] leaving the ended cloud failed', {
                    error,
                    data: { cloudId },
                });
            } finally {
                endingClouds.delete(cloudId);
            }
        },
        [removeJoinedCloud, dropServerJoinedCloud, queryClient, cloudRepository, logoutCloudSession, t]
    );
};

export const useIsActiveCloudOwner = (): boolean => {
    const { userRole, isCloudActive } = runtime.session.useRuntimeProfile();
    return isCloudActive && userRole === 'owner';
};

export const useCloudMembership = () => {
    const { cloud: cloudRepository } = runtime.data.useRuntimeRepositories();
    const [isPending, setIsPending] = useState(false);

    const run = useCallback(async <T>(cloudId: string, call: () => Promise<T>): Promise<T> => {
        if (openCloudId() !== cloudId) throw new Error(`cloud[${cloudId}] is not the open cloud`);
        setIsPending(true);
        try {
            return await call();
        } finally {
            setIsPending(false);
        }
    }, []);

    const leave = useCallback(
        (cloudId: string) => run(cloudId, () => cloudRepository.leaveCloud()),
        [run, cloudRepository]
    );
    const remove = useCallback(
        (cloudId: string, userId: string) => run(cloudId, () => cloudRepository.leaveCloud(userId)),
        [run, cloudRepository]
    );
    const lift = useCallback(
        (cloudId: string, userId: string) => run(cloudId, () => cloudRepository.rejoinCloudMember(userId)),
        [run, cloudRepository]
    );

    return { leave, remove, lift, isPending };
};
