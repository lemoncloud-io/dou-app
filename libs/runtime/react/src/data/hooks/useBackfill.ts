import { useEffect, useMemo, useRef } from 'react';
import { useIsMutating } from '@tanstack/react-query';

import { RELAY_CLOUD_ID, type DomainChannel } from '@chatic/data-model';
import { getCloudRepositories } from '@chatic/runtime/api/data';
import { SWITCH_CLOUD_MUTATION_KEY, SWITCH_SITE_MUTATION_KEY } from '@chatic/runtime/api/session';
import {
    BackfillEngine,
    ChatBackfillTarget,
    createConfigBackfillOptions,
    EnabledGate,
    FixedDepth,
    ForegroundGate,
    ForegroundPeriodicScheduler,
    IntervalAndDailyBudget,
    MetaProgressStore,
    MetaUsageStore,
    NotSwitchingGate,
    RecentActivityFirst,
    SocketVerifiedGate,
    UserFeedIdleGate,
    type ChatBackfillRoom,
} from '@chatic/runtime/engine';

import { useCloudVerified } from '../../connection/hooks/useCloudVerified';
import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';
import { useUidInCloud } from '../../session/hooks/session/readers/useUidInCloud';
import { userFeedActivity } from './userFeedActivity';

export interface UseBackfillInput {
    channels: readonly DomainChannel[];
    isForeground: boolean;
}

const roomsOf = (channels: readonly DomainChannel[], cid: string, uid: string): ChatBackfillRoom[] =>
    channels
        .filter(channel => !!channel.id && (channel.cid || RELAY_CLOUD_ID) === cid)
        .filter(channel => channel.stereo !== 'self' || !channel.ownerId || channel.ownerId === uid)
        .map(channel => ({
            key: channel.id,
            lastNo: channel.chatNo ?? 0,
            activityAt: channel.lastChat$?.createdAt ?? channel.updatedAt,
        }));

export const useBackfill = ({ channels, isForeground }: UseBackfillInput): void => {
    const cid = useSessionSelection().selectedCloudId || RELAY_CLOUD_ID;
    const uid = useUidInCloud(cid);
    const isVerified = useCloudVerified(cid);
    const isSwitching =
        useIsMutating({ mutationKey: SWITCH_SITE_MUTATION_KEY }) +
            useIsMutating({ mutationKey: SWITCH_CLOUD_MUTATION_KEY }) >
        0;

    const channelsRef = useRef(channels);
    channelsRef.current = channels;
    const hasRooms = channels.length > 0;

    const gates = useMemo(
        () => ({
            verified: new SocketVerifiedGate(),
            settled: new NotSwitchingGate(),
            foreground: new ForegroundGate(),
        }),
        []
    );
    // ratchet-allow useEffect -- hands the app's state to the headless engine's gates
    useEffect(() => {
        gates.settled.set(!isSwitching);
        gates.foreground.set(isForeground);
        gates.verified.set(isVerified);
    }, [gates, isSwitching, isForeground, isVerified]);

    // ratchet-allow useEffect -- the engine lives as long as the selected cloud and its user
    useEffect(() => {
        if (!uid || !hasRooms) return;
        const { chat, syncMeta } = getCloudRepositories(cid);
        const target = new ChatBackfillTarget(chat, () =>
            roomsOf(channelsRef.current, cid, uid).filter(room => !userFeedActivity.isRoomOpen(cid, room.key))
        );
        const options = createConfigBackfillOptions(target.kind);
        const engine = new BackfillEngine({
            target,
            order: new RecentActivityFirst(),
            window: new FixedDepth(options),
            gates: [
                gates.verified,
                gates.settled,
                gates.foreground,
                new UserFeedIdleGate(userFeedActivity),
                new EnabledGate(options),
            ],
            budget: new IntervalAndDailyBudget(target.kind, new MetaUsageStore(syncMeta), options),
            progress: new MetaProgressStore(syncMeta),
            scheduler: new ForegroundPeriodicScheduler([gates.verified, gates.foreground], options),
            options,
        });
        return engine.start();
    }, [cid, uid, hasRooms, gates]);
};
