import { useCallback, useRef, useState } from 'react';

import { logger } from '@chatic/logger';
import type { DomainChannel } from '@chatic/data-model';
import { selectedCloudAvatar, type AvatarChange } from '@chatic/runtime/api/avatar';
import type {
    ChannelCreateInput,
    ChannelDeleteInput,
    ChannelUpdateInput,
    ChannelUpdateJoinInput,
    ChatInviteInput,
    ChatLeaveInput,
} from '@lemoncloud/chatic-sockets-api';
import type { JoinNotify } from '@lemoncloud/chatic-socials-api';

import { useSessionSelection } from '../../session';
import { useRuntimeRepositories } from './useRuntimeRepositories';
import { useSwitchGuard } from './useSwitchGuard';
import { RELAY_CLOUD_ID } from '@chatic/data-model';

export type ChannelMutationKey = 'start' | 'update' | 'delete' | 'leave' | 'invite' | 'notify';

export type ChannelMutationsPending = Record<ChannelMutationKey, boolean>;

export interface ChannelNotifyInput {
    channelId: string;
    userId: string;
    notify: JoinNotify;
}

const IDLE: ChannelMutationsPending = {
    start: false,
    update: false,
    delete: false,
    leave: false,
    invite: false,
    notify: false,
};

const UPDATABLE_FIELDS = ['name', 'desc', 'thumbnail', 'uploadId'] as const;

const refuse = (message: string): Promise<never> => Promise.reject(new Error(message));

export interface ChannelMutationsSources {
    useRuntimeRepositories: typeof useRuntimeRepositories;
    useSessionSelection: typeof useSessionSelection;
    useSwitchGuard: typeof useSwitchGuard;
}

export const createChannelMutationsHook = (sourcesOf: () => ChannelMutationsSources) => {
    const useBoundChannelMutations = () => {
        const sources = sourcesOf();
        const { channel: channelRepository, join: joinRepository } = sources.useRuntimeRepositories();
        const { selectedCloudId, selectedSiteId } = sources.useSessionSelection();
        const { switchesSettled, liveSelection } = sources.useSwitchGuard();
        const [isPending, setIsPending] = useState<ChannelMutationsPending>(IDLE);

        const startRef = useRef({ cloudId: selectedCloudId, placeId: selectedSiteId });
        startRef.current = { cloudId: selectedCloudId, placeId: selectedSiteId };

        const run = useCallback(<T>(key: ChannelMutationKey, op: () => Promise<T>): Promise<T> => {
            setIsPending(prev => ({ ...prev, [key]: true }));
            return op()
                .catch((error: unknown) => {
                    logger.error('CHANNEL', `channel ${key} failed`, { error });
                    throw error;
                })
                .finally(() => setIsPending(prev => ({ ...prev, [key]: false })));
        }, []);

        const createChannel = useCallback(
            (payload: ChannelCreateInput, avatar?: AvatarChange): Promise<DomainChannel> => {
                if (!payload.stereo) return refuse('stereo is required');
                const startedAt = startRef.current;
                return run('start', async () => {
                    await switchesSettled();
                    const now = liveSelection();
                    if ((now.cloudId ?? RELAY_CLOUD_ID) !== startedAt.cloudId || now.placeId !== startedAt.placeId) {
                        throw new Error('[createChannel] the place changed before the channel was created');
                    }
                    const image = await selectedCloudAvatar(avatar ?? undefined);
                    return channelRepository.createChannel({ ...payload, ...image }, startedAt.placeId ?? '');
                });
            },
            [channelRepository, run, switchesSettled, liveSelection]
        );

        const updateChannel = useCallback(
            (payload: ChannelUpdateInput, avatar?: AvatarChange): Promise<DomainChannel> => {
                if (!payload.channelId) return refuse('channelId is required');
                const fields = payload as Partial<Record<(typeof UPDATABLE_FIELDS)[number], unknown>>;
                if (avatar === undefined && UPDATABLE_FIELDS.every(field => fields[field] === undefined)) {
                    return refuse('name, desc or thumbnail is required');
                }
                return run('update', async () =>
                    channelRepository.updateChannel({ ...payload, ...(await selectedCloudAvatar(avatar)) })
                );
            },
            [channelRepository, run]
        );

        const deleteChannel = useCallback(
            (payload: ChannelDeleteInput): Promise<DomainChannel> => {
                if (!payload.channelId) return refuse('channelId is required');
                return run('delete', () => channelRepository.deleteChannel(payload));
            },
            [channelRepository, run]
        );

        const leaveChannel = useCallback(
            (payload: ChatLeaveInput): Promise<DomainChannel> => {
                if (!payload.channelId) return refuse('channelId is required');
                return run('leave', async () => {
                    const domain = await channelRepository.leaveChannel(payload);
                    if (payload.userId) {
                        try {
                            await joinRepository.cacheWrite({
                                id: `${payload.channelId}@${payload.userId}`,
                                channelId: payload.channelId,
                                userId: payload.userId,
                                joined: 0,
                                reason: 'kicked',
                            });
                        } catch (error) {
                            logger.error('CHANNEL', 'kick succeeded but local join mark failed', {
                                error,
                                data: { channelId: payload.channelId },
                            });
                            throw error;
                        }
                    }
                    return domain;
                });
            },
            [channelRepository, joinRepository, run]
        );

        const inviteChannel = useCallback(
            (payload: ChatInviteInput): Promise<DomainChannel> => {
                if (!payload.channelId) return refuse('channelId is required');
                if (!payload.userIds?.length) return refuse('userIds is required');
                return run('invite', () => channelRepository.inviteChannel(payload));
            },
            [channelRepository, run]
        );

        const setChannelNotify = useCallback(
            ({ channelId, userId, notify }: ChannelNotifyInput): Promise<void> => {
                if (!channelId) return refuse('channelId is required');
                if (!userId) return refuse('userId is required');
                const payload = { channelId, userId, notify } as unknown as ChannelUpdateJoinInput;
                return run('notify', () => joinRepository.updateJoin(payload)).then(receipt => receipt.delivered);
            },
            [joinRepository, run]
        );

        const isMutating = Object.values(isPending).some(Boolean);

        return {
            createChannel,
            updateChannel,
            deleteChannel,
            leaveChannel,
            inviteChannel,
            setChannelNotify,
            isPending,
            isMutating,
        };
    };
    return useBoundChannelMutations;
};

export const useChannelMutations = createChannelMutationsHook(() => ({
    useRuntimeRepositories,
    useSessionSelection,
    useSwitchGuard,
}));
