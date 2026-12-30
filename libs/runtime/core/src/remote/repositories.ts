import type { PageAuthRepository, PagePairingRepository, PageRepositories } from '../engine/data/pageRepositories';
import type { RuntimeData } from '../engine/data/runtimeData';
import type { CheckedCrossing, PromiseCrossing } from './wire';

type RepositoryCrossing = 'call' | 'receipt' | 'stream' | 'send' | 'local';

type CrossingOf<Method> = Method extends (...args: never[]) => infer Result
    ? Result extends Promise<infer Value>
        ? PromiseCrossing<Value>
        : Result extends () => void
          ? 'stream'
          : [Result] extends [void]
            ? 'send'
            : 'local'
    : 'local';

type CrossingsOf<Repository> = { [Method in keyof Repository]: CrossingOf<Repository[Method]> };

export const REPOSITORY_METHODS = {
    auth: {
        sendPhoneCode: 'call',
        verifyPhoneCode: 'call',
        confirmPhoneCode: 'call',
        verifySocialAccount: 'call',
        confirmSocialAccount: 'call',
        registerUser: 'call',
        registerUserV2: 'call',
        findAlias: 'call',
        verifyAlias: 'call',
        fetchInviteInfo: 'call',
        sendInviteAcceptCode: 'call',
        issueInviteAcceptToken: 'call',
        linkGuest: 'call',
        listJoinedClouds: 'call',
    } satisfies CrossingsOf<PageAuthRepository>,
    channel: {
        observeList: 'stream',
        observeItem: 'stream',
        refreshList: 'call',
        fetchList: 'call',
        syncChannels: 'call',
        createChannel: 'call',
        startDm: 'call',
        updateChannel: 'call',
        inviteChannel: 'call',
        leaveChannel: 'call',
        deleteChannel: 'call',
        evictLeftChannels: 'call',
        dropMemberFromChannels: 'call',
        getSelfChannel: 'call',
        refreshOne: 'call',
        refreshOneInCloud: 'call',
        cacheRead: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['channel']>,
    chat: {
        observeList: 'stream',
        observeLastList: 'stream',
        refreshList: 'call',
        observeFeedCoverage: 'stream',
        getChat: 'call',
        sendChat: 'call',
        updateChat: 'call',
        deleteChat: 'call',
        setReaction: 'call',
        startUploads: 'call',
        completeUploads: 'call',
        readUpload: 'call',
        canReadUploads: 'call',
        createPendingImageChat: 'call',
        sendPendingImageChat: 'call',
        failPendingImageChat: 'call',
        listPendingImageChats: 'call',
        cacheRead: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheWriteMany: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
        cacheClearByChannelId: 'call',
        listRoomMedia: 'call',
        countRoomMedia: 'call',
    } satisfies CrossingsOf<PageRepositories['chat']>,
    cloud: {
        observeList: 'stream',
        observeItem: 'stream',
        getCloud: 'call',
        updateCloud: 'call',
        leaveCloud: 'call',
        rejoinCloudMember: 'call',
        listCloudLeaves: 'call',
        cacheRead: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
        fetchCloudCatalog: 'call',
        verifyCloudEmail: 'call',
        makeCloud: 'call',
        releaseCloud: 'call',
        retryCloudSetup: 'call',
        fetchCloudUsage: 'call',
        fetchMiniAppUrl: 'call',
        saveMiniAppUrl: 'call',
        fetchCloudMembers: 'call',
        fetchCloudGrants: 'call',
        issueCloudGrant: 'call',
        revokeCloudGrant: 'call',
        updateCloudGrant: 'call',
        receiveCloudGrantKey: 'call',
        listMiniApps: 'call',
        addMiniApp: 'call',
        updateMiniApp: 'call',
        removeMiniApp: 'call',
        listFavoriteMiniApps: 'call',
        changeFavoriteMiniApps: 'call',
    } satisfies CrossingsOf<PageRepositories['cloud']>,
    device: {
        syncDevice: 'send',
        syncStatus: 'send',
        updateRemotePushMute: 'call',
    } satisfies CrossingsOf<PageRepositories['device']>,
    invite: {
        list: 'call',
        create: 'call',
        get: 'call',
        accept: 'call',
        cancel: 'call',
        reject: 'call',
        cacheReadList: 'call',
        observeList: 'stream',
        dismiss: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['invite']>,
    join: {
        observeList: 'stream',
        readChat: 'receipt',
        updateJoin: 'receipt',
        sendRead: 'call',
        sendJoinUpdate: 'call',
        writeMyJoinLocally: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['join']>,
    pairing: {
        requestPairing: 'call',
        checkPairing: 'call',
        approvePairing: 'call',
        denyPairing: 'call',
        listPairings: 'call',
        revokePairing: 'call',
    } satisfies CrossingsOf<PagePairingRepository>,
    profile: {
        observeList: 'stream',
        observeItem: 'stream',
        refreshItem: 'call',
        getMyProfile: 'call',
        setMyProfile: 'call',
        syncProfiles: 'call',
        syncProfilesOf: 'call',
        cacheRead: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['profile']>,
    report: {
        submitIssue: 'call',
        uploadLogBatch: 'call',
    } satisfies CrossingsOf<PageRepositories['report']>,
    place: {
        observeList: 'stream',
        observeItem: 'stream',
        refreshList: 'call',
        createPlace: 'call',
        updatePlace: 'call',
        deletePlace: 'call',
        leavePlace: 'call',
        removeMember: 'call',
        isPlaceDeleted: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['place']>,
    subscription: {
        fetchPlans: 'call',
        fetchMembershipInfo: 'call',
        validateMembership: 'call',
        markDrops: 'call',
        fetchAdminMemberships: 'call',
        updateMembershipByAdmin: 'call',
        refundSubscriptionByAdmin: 'call',
        fetchAdminClouds: 'call',
        fetchSubscriptionCards: 'call',
        issueBillingKey: 'call',
        startSubscription: 'call',
        changeSubscription: 'call',
        cancelSubscription: 'call',
        addCard: 'call',
        setDefaultCard: 'call',
        removeCard: 'call',
    } satisfies CrossingsOf<PageRepositories['subscription']>,
    user: {
        observeList: 'stream',
        observeItem: 'stream',
        getMyProfile: 'call',
        updateProfile: 'call',
        getMyWorkEmail: 'call',
        updateMyWorkEmail: 'call',
        requestInvite: 'call',
        requestInviteBatch: 'call',
        syncChannelUsers: 'call',
        forgetChannelMember: 'call',
        refreshList: 'call',
        listPlaceMembers: 'call',
        listDevices: 'call',
        unlinkDevice: 'call',
        cacheRead: 'call',
        cacheReadList: 'call',
        cacheWrite: 'call',
        cacheWriteMany: 'call',
        cacheDelete: 'call',
        cacheClear: 'call',
        listRelayUsers: 'call',
        tryFetchProfile: 'call',
    } satisfies CrossingsOf<PageRepositories['user']>,
    webhook: {
        list: 'call',
        issue: 'call',
        setPaused: 'call',
        setExpiresAt: 'call',
        remove: 'call',
    } satisfies CrossingsOf<PageRepositories['webhook']>,
    syncMeta: {
        getSyncedAt: 'call',
        setSyncedAt: 'call',
        readBackfillRange: 'call',
        writeBackfillRange: 'call',
        forgetBackfill: 'call',
        readBackfillUsage: 'call',
        addBackfillUsage: 'call',
        cacheClear: 'call',
    } satisfies CrossingsOf<PageRepositories['syncMeta']>,
} as const satisfies { [Repository in keyof PageRepositories]: unknown };

const repositoryMethodsCrossing = (...crossings: RepositoryCrossing[]): readonly string[] =>
    Object.entries(REPOSITORY_METHODS).flatMap(([repository, methods]) =>
        Object.entries(methods as Record<string, RepositoryCrossing>)
            .filter(([, crossing]) => crossings.includes(crossing))
            .map(([method]) => `${repository}.${method}`)
    );

export const REPOSITORY_CALL_METHODS: readonly string[] = repositoryMethodsCrossing('call', 'send', 'receipt');

export const REPOSITORY_STREAMS: readonly string[] = repositoryMethodsCrossing('stream');

export const REPOSITORY_RECEIPTS: readonly string[] = repositoryMethodsCrossing('receipt');

export const DATA_TARGET = 'data';

export const DATA_CLOUD_TARGET = 'data@cloud';

type DataCrossing = 'view' | 'call' | 'stream' | 'local';

const dataMembers: { [Member in keyof RuntimeData]: CheckedCrossing<RuntimeData[Member], DataCrossing> } = {
    repositories: 'local',
    cloudRepositories: 'local',
    sendChatInCloud: 'call',
    waitForCloudSocket: 'call',
    holdCloud: 'stream',
    recoverInvitedCloud: 'call',
    syncInvitedCloudName: 'call',
    syncPairedCloudName: 'call',
    clearLocalCaches: 'call',
    requestSyncCursorReset: 'call',
    observeStateOutbox: 'stream',
    cacheMetrics: 'call',
    resetCacheMetrics: 'call',
    searchCache: 'call',
    resolveCacheContext: 'call',
    registerDeviceToken: 'call',
};

export const DATA_CALL_METHODS = (Object.keys(dataMembers) as (keyof RuntimeData)[]).filter(
    member => dataMembers[member] === 'call'
);
export const DATA_STREAMS = (Object.keys(dataMembers) as (keyof RuntimeData)[]).filter(
    member => dataMembers[member] === 'stream'
);
