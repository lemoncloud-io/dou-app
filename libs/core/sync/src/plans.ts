import type {
    ChatMessageLike,
    ChatSyncSnapshot,
    ChatSyncTarget,
    DomainSyncContext,
    DomainSyncPlan,
    SyncFailureDecision,
    SyncFailureInfo,
} from '@lemoncloud/chatic-sockets-lib';
import {
    ChannelSyncPlan,
    ChatSyncPlan,
    JoinSyncPlan,
    PlaceSyncPlan,
    ProfileSyncPlan,
} from '@lemoncloud/chatic-sockets-lib';
import { toDomainChannel, toDomainChat, toDomainJoin, toDomainPlace, toDomainProfile } from '@chatic/data-model';
import { syncDataGraph } from './dataGraph';
import type { ChannelView, ChatView, ProfileView } from '@lemoncloud/chatic-socials-api';
import type { MySiteView } from '@lemoncloud/chatic-backend-api';
import { logger } from '@chatic/logger';

import type { SlotKey } from '@chatic/transport';
import { clearRefusedChannel, recordRefusedChannel } from './refusedChannels';

const KEEP_SNAPSHOT_ON_RECONNECT = { resetSnapshotOnConnected: false } as const;

const reportStop = <TPlan extends DomainSyncPlan<any>>(plan: TPlan): TPlan => {
    const original = plan.onStopped?.bind(plan);

    plan.onStopped = (target, info: SyncFailureInfo, ctx) => {
        logger.error('SYNC', `sync target stopped — ${plan.domain}, local rows dropped`, {
            error: info.error,
            data: {
                domain: plan.domain,
                targetType: target.type,
                targetId: target.id,
                kind: info.kind,
                failures: info.failures,
                goneStreak: info.goneStreak,
            },
        });

        original?.(target, info, ctx);
    };

    return plan;
};

const persist = (what: string, write: () => unknown): void => {
    void (async () => write())().catch((error: unknown) => {
        logger.error('SYNC', `cache write failed — ${what}`, { error, data: { what } });
    });
};

const GONE_STOP_AFTER = 2;

const reportRefusal = <TPlan extends DomainSyncPlan<any>>(plan: TPlan): TPlan => {
    const policy = plan.failurePolicy;
    Object.assign(plan, {
        failurePolicy: {
            ...policy,
            stopAfter: policy?.stopAfter ?? GONE_STOP_AFTER,
            decide: (info: SyncFailureInfo): SyncFailureDecision => {
                if (info.kind === 'gone' && info.target.type === 'channel' && info.target.id) {
                    recordRefusedChannel(info.target.id);
                }
                if (policy?.decide) return policy.decide(info);
                const stopAfter = policy?.stopAfter ?? GONE_STOP_AFTER;
                return info.kind === 'gone' && info.goneStreak >= stopAfter ? 'stop' : 'retry';
            },
        },
    });
    return plan;
};

const SERVER_ROSTER_CAP = 100;

const leavesOut = ({ memberIds }: ChannelView, uid: string | undefined): boolean =>
    !!uid && !!memberIds?.length && memberIds.length < SERVER_ROSTER_CAP && !memberIds.includes(uid);

const keepChatCursorForward = <TView extends ChatMessageLike>(
    plan: ChatSyncPlan<TView>,
    getUid: () => string | undefined
): ChatSyncPlan<TView> => {
    const resolved = new Map<string, number>();
    const forward = (ctx: DomainSyncContext): DomainSyncContext => {
        const uid = getUid();
        const writeSnapshot: DomainSyncContext['writeSnapshot'] = (target, snapshot) => {
            if (getUid() !== uid) return;
            const key = `${uid ?? ''}|${plan.getKey(target as ChatSyncTarget)}`;
            const next = snapshot as ChatSyncSnapshot | undefined;
            if (!next) return ctx.writeSnapshot(target, next);
            const lastNo = Math.max(next.lastNo ?? 0, resolved.get(key) ?? 0);
            resolved.set(key, lastNo);
            ctx.writeSnapshot(target, { ...next, lastNo });
        };
        return { ...ctx, writeSnapshot };
    };
    const { onConnected, onTrigger, updateLocalState } = plan;

    return Object.assign(plan, {
        onConnected: (target, ctx) => onConnected(target, forward(ctx)),
        onTrigger: (target, message, ctx) => onTrigger(target, message, forward(ctx)),
        updateLocalState: (target, snapshot, ctx) => updateLocalState(target, snapshot, forward(ctx)),
    } satisfies Partial<DomainSyncPlan<ChatSyncTarget>>);
};

export const createSyncPlans = (slot: SlotKey): DomainSyncPlan[] => {
    const cid: string = slot;
    const getRepositories = () => syncDataGraph.get().getScopedRepositories(cid);
    const getContext = () => syncDataGraph.get().getScopedContext(cid);

    return [
        reportRefusal(
            reportStop(
                new ChannelSyncPlan<ChannelView>({
                    ...KEEP_SNAPSHOT_ON_RECONNECT,
                    onUpdate: (target, view) => {
                        const { uid } = getContext();
                        const isLeftOut = leavesOut(view, uid);
                        if (target.id && !isLeftOut) clearRefusedChannel(target.id);
                        const { channel } = getRepositories();
                        persist('channel update', async () => {
                            const row = toDomainChannel(view, getContext());
                            if (isLeftOut) {
                                const cached = await channel.cacheRead(row.id);
                                if (getContext().uid !== uid) return;
                                if (!cached) return recordRefusedChannel(row.id);
                            }
                            await channel.cacheWrite(row);
                        });
                    },
                    onRemove: target => {
                        const { id } = target;
                        if (!id) return;
                        const { channel } = getRepositories();
                        persist('channel remove', () => channel.cacheDelete(id));
                    },
                })
            )
        ),
        reportStop(
            new PlaceSyncPlan<MySiteView>({
                ...KEEP_SNAPSHOT_ON_RECONNECT,
                onUpdate: (_target, view) => {
                    const { place } = getRepositories();
                    persist('place update', () => place.cacheWrite(toDomainPlace(view, getContext())));
                },
                onRemove: target => {
                    const { id } = target;
                    if (!id) return;
                    const { place } = getRepositories();
                    persist('place remove', () => place.cacheDelete(id));
                },
            })
        ),
        reportStop(
            new ProfileSyncPlan<ProfileView>({
                ...KEEP_SNAPSHOT_ON_RECONNECT,
                onUpdate: (_target, view) => {
                    const { profile } = getRepositories();
                    persist('profile update', () => profile.cacheWrite(toDomainProfile(view, getContext())));
                },
                onRemove: target => {
                    const { id } = target;
                    if (!id) return;
                    const { profile } = getRepositories();
                    persist('profile remove', () => profile.cacheDelete(id));
                },
            })
        ),
        reportStop(
            keepChatCursorForward(
                new ChatSyncPlan<ChatView>({
                    onApply: (_target, applied) => {
                        if (!applied.length) return;
                        const { chat } = getRepositories();
                        const scope = getContext();
                        persist('chat apply', () =>
                            chat.cacheWriteMany(applied.map(view => toDomainChat(view, scope)))
                        );
                    },
                    onUpdate: (_target, changed) => {
                        const { chat } = getRepositories();
                        persist('chat update', () => chat.cacheWrite(toDomainChat(changed, getContext())));
                    },
                }),
                () => getContext().uid
            )
        ),
        reportStop(
            new JoinSyncPlan({
                ...KEEP_SNAPSHOT_ON_RECONNECT,
                onUpdate: (_target, view) => {
                    const { join, user } = getRepositories();
                    const row = toDomainJoin(view, getContext());
                    persist('join update', () => join.cacheWrite(row));
                    if (row.joined === 0 && (row.joinedNo || row.reason) && row.channelId && row.userId) {
                        persist('member drop', () => user.forgetChannelMember(row.channelId, row.userId));
                    }
                },
                onRemove: target => {
                    const { id } = target;
                    if (!id) return;
                    const { join, chat, user } = getRepositories();
                    persist('join remove', () => join.cacheDelete(id));

                    const separator = id.lastIndexOf('@');
                    if (separator <= 0) return;
                    const channelId = id.slice(0, separator);
                    const userId = id.slice(separator + 1);
                    if (userId) persist('member drop', () => user.forgetChannelMember(channelId, userId));
                    if (userId && userId === getContext().uid) {
                        persist('chat clear on leave', () => chat.cacheClearByChannelId(channelId));
                    }
                },
            })
        ),
    ];
};
