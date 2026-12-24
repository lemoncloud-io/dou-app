import type { CloudView, MySiteMemberView, MySiteView } from '@lemoncloud/chatic-backend-api';
import type { PlaceUserView } from '@lemoncloud/chatic-sockets-api/dist/lib/place/types';
import type {
    ChannelView,
    ChatView,
    JoinView,
    ProfileDisplay,
    ProfileView,
    UserView,
} from '@lemoncloud/chatic-socials-api';
import type { DataContext } from './context';
import type {
    DomainChannel,
    DomainChat,
    DomainCloud,
    DomainJoin,
    DomainPlace,
    DomainPlaceMember,
    DomainProfile,
    DomainUser,
} from './models';
import { dmPlaceOf, isCloudDm, RELAY_CLOUD_ID } from './channelScope';

type ApiInput<TView, TDomain> = TView & Partial<TDomain>;

const toEpochMs = (value: unknown): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = new Date(value).getTime();
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
};

const toStringSafe = (value: unknown): string => {
    return typeof value === 'string' ? value : '';
};

const toNumberSafe = (value: unknown, fallback = 0): number => {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const toBooleanSafe = (value: unknown, fallback = false): boolean => {
    return typeof value === 'boolean' ? value : fallback;
};

const parseProfileId = (value: unknown): { sid: string; uid: string } => {
    const raw = toStringSafe(value);
    if (!raw) return { sid: '', uid: '' };
    const separator = raw.includes('@') ? '@' : raw.includes(':') ? ':' : '';
    if (!separator) return { sid: '', uid: '' };
    const [sid, uid] = raw.split(separator, 2);
    return {
        sid: toStringSafe(sid),
        uid: toStringSafe(uid),
    };
};

const normalizeJoinId = (id: unknown, channelId: unknown, userId: unknown): string => {
    const rawId = toStringSafe(id);
    if (rawId.includes('@')) return rawId;
    const normalizedChannelId = toStringSafe(channelId);
    const normalizedUserId = toStringSafe(userId);
    if (normalizedChannelId && normalizedUserId && rawId === `${normalizedChannelId}:${normalizedUserId}`) {
        return `${normalizedChannelId}@${normalizedUserId}`;
    }
    return rawId;
};

export const toDomainChannel = (api: ApiInput<ChannelView, DomainChannel>, context: DataContext): DomainChannel => {
    const cid = context.cid || RELAY_CLOUD_ID;
    const id = toStringSafe(api.id);
    const sid = isCloudDm({ stereo: api.stereo, cid })
        ? dmPlaceOf({ id, sid: api.sid, $: api.$ })
        : api.sid || api.$?.sid || context.sid || '';

    return {
        ...api,
        id,
        cid,
        sid,
        isNotificationEnabled: toBooleanSafe(api.isNotificationEnabled, true),
    };
};

export const toDomainChat = (api: ApiInput<ChatView, DomainChat>, context: DataContext): DomainChat => {
    const createdAtMs = toEpochMs(api.createdAt);
    const updatedAtMs = toEpochMs(api.updatedAt);
    const cid = context.cid || RELAY_CLOUD_ID;

    return {
        ...api,
        id: toStringSafe(api.id),
        tempId: api.tempId || undefined,
        cid,
        channelId: toStringSafe(api.channelId),
        chatNo: toNumberSafe(api.chatNo, 0),
        isPending: toBooleanSafe(api.isPending, false),
        isFailed: toBooleanSafe(api.isFailed, false),
        createdAtMs,
        updatedAtMs,
    };
};

export const toDomainJoin = (api: ApiInput<JoinView, DomainJoin>, context: DataContext): DomainJoin => {
    const cid = context.cid || RELAY_CLOUD_ID;
    const channelId = toStringSafe(api.channelId);
    const userId = toStringSafe(api.userId);

    return {
        ...api,
        id: normalizeJoinId(api.id, channelId, userId),
        cid,
        channelId,
        userId,
        joined: toNumberSafe(api.joined, 1),
        readNo: toNumberSafe(api.readNo ?? api.chatNo, 0),
    };
};

export const toDomainJoinFromUser = (
    user: { id?: string; $join?: JoinView },
    context: DataContext,
    channelId?: string
): DomainJoin | null => {
    const join = user.$join;
    if (!join) return null;
    const joinChannelId = join.channelId || channelId;
    const joinUserId = join.userId || user.id;
    return toDomainJoin(
        {
            ...join,
            channelId: joinChannelId,
            userId: joinUserId,
            id: join.id || (joinChannelId && joinUserId ? `${joinChannelId}@${joinUserId}` : undefined),
        } as JoinView,
        context
    );
};

export const toDomainUser = (
    api: ApiInput<UserView, DomainUser> & { channelId?: string; $join?: { channelId?: string } },
    context: DataContext
): DomainUser => {
    const channelId = toStringSafe(api.channelId);
    const joinedChannelId = toStringSafe(api.$join?.channelId);
    const channelIds = [channelId, joinedChannelId].filter(Boolean);
    const cid = context.cid || RELAY_CLOUD_ID;

    const { $join: _join, ...rest } = api;
    return {
        ...rest,
        id: toStringSafe(api.id),
        cid,
        channelIds: Array.from(new Set(channelIds)),
    };
};

export const toDomainPlaceMember = (
    view: PlaceUserView & Pick<MySiteMemberView, 'leaveStatus'>,
    context: DataContext
): DomainPlaceMember => {
    const member: DomainPlaceMember = { id: toStringSafe(view.id), cid: context.cid || RELAY_CLOUD_ID };
    if (view.name) member.name = view.name;
    if (view.nick) member.nick = view.nick;
    if (view.photo) member.thumbnail = view.photo;
    if (view.uploadId != null) member.uploadId = view.uploadId;
    if (view.isOwner != null) member.isOwner = !!view.isOwner;
    if (view.leaveStatus === 'leaved' || view.leaveStatus === 'banned') member.leaveStatus = view.leaveStatus;
    return member;
};

export const toDomainPlace = (api: ApiInput<MySiteView, DomainPlace>, context: DataContext): DomainPlace => {
    const rawType = api.type;
    const normalizedType = rawType === 'site' || rawType === 'user' ? rawType : undefined;
    const cid = context.cid || RELAY_CLOUD_ID;

    return {
        ...api,
        id: toStringSafe(api.id),
        cid,
        order: toNumberSafe(api.order, Number.MAX_SAFE_INTEGER),
        type: normalizedType,
        stereo: api.stereo === '' ? '' : undefined,
    };
};

export const toDomainProfile = (
    api: ApiInput<ProfileView, DomainProfile> & Partial<ProfileDisplay>,
    context: DataContext
): DomainProfile => {
    const parsedId = parseProfileId(api.id);
    const sid = toStringSafe(api.siteId || api.sid) || parsedId.sid || context.sid || '';
    const uid = toStringSafe(api.uid || api.userId) || parsedId.uid || context.uid || '';
    const updatedAtMs = toEpochMs(api.updatedAt);
    const id = sid && uid ? `${sid}@${uid}` : toStringSafe(api.id);
    const cid = context.cid || RELAY_CLOUD_ID;

    return {
        ...api,
        id,
        cid,
        sid,
        uid,
        userId: toStringSafe(api.userId) || uid,
        updatedAtMs,
    };
};

export const toDomainCloud = (api: ApiInput<CloudView, DomainCloud>, context: DataContext): DomainCloud => {
    const cid = context.cid || RELAY_CLOUD_ID;

    return {
        ...api,
        id: toStringSafe(api.id),
        cid,
        name: toStringSafe(api.name) || undefined,
        backend: toStringSafe(api.backend) || undefined,
        wss: toStringSafe(api.wss) || undefined,
        cloudType: api.cloudType === 'invited' || api.cloudType === 'owner' ? api.cloudType : undefined,
    };
};
