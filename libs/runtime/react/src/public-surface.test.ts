import * as headless from '@chatic/runtime';
import { HOST_PORT_NAMES, host } from '@chatic/runtime/api';

import * as api from './index';
import {
    browserAppShell,
    browserDiagnostics,
    browserFiles,
    browserHostPorts,
    browserLinks,
    browserMedia,
    browserPush,
    browserSignIn,
} from './testing';

const GROUPS: Record<string, readonly string[]> = {
    boot: [
        'RuntimeProvider',
        'discardWebSessionCopy',
        'hasWebSessionCopy',
        'initAppRuntime',
        'isNativeApp',
        'prepareSecretStorage',
        'webTransport',
    ],
    session: [
        'INVITE_LOGIN_UNKNOWN',
        'PHONE_LOGIN_NOTHING_PENDING',
        'PHONE_LOGIN_NO_TOKEN',
        'PHONE_LOGIN_SWITCH_FAILED',
        'SWITCH_CLOUD_MUTATION_KEY',
        'SWITCH_SITE_MUTATION_KEY',
        'authFailureReaction',
        'cancelPhoneLogin',
        'classifyPairingError',
        'clearSiteSelection',
        'confirmPhoneLogin',
        'createCredentialsByProvider',
        'fetchAccountProfile',
        'deviceDisplayName',
        'fetchInviteInfoWithCode',
        'forgetInviteLogin',
        'forgetRefusedPairedCloud',
        'getActiveServerContext',
        'getActiveSessionUser',
        'getCommittedSessionSiteId',
        'getGlobalSessionContext',
        'getIdentityContext',
        'getRelaySessionUser',
        'getUidInCloud',
        'inviteFlowMutation',
        'inviteInfoQuery',
        'isInOwnCloudSession',
        'isPairedSession',
        'isRefusedForEndedPairing',
        'isSessionKey',
        'loginMutation',
        'loginRelayGuestByDeviceMutation',
        'loginRelaySocialMutation',
        'logoutCloudSessionMutation',
        'logoutSession',
        'pairingClientOf',
        'patchRelaySessionUser',
        'refreshCloudTokens',
        'INVITE_ACCEPT_MAX_OTP_MISSES',
        'adoptJoinedDeviceClouds',
        'createInviteAcceptFlow',
        'guestSaveCandidates',
        'guestSaveConflictOf',
        'hiddenCloudAccess',
        'isOtpFailure',
        'linkedAccountAfterSave',
        'mergeJoinedClouds',
        'needsInvitePhoneVerify',
        'saveGuestClouds',
        'summarizeGuestSave',
        'refusedCloudIdsOf',
        'registerSessionLogoutCallback',
        'registerUserWithInviteCode',
        'retryPhoneLogin',
        'siteSwitchMutation',
        'switchCloudSessionMutation',
        'traceCloudSwitch',
        'updateAccountProfile',
        'useCloudCredentialGuard',
        'useDynamicDeviceId',
        'useFindAlias',
        'useGlobalSession',
        'useInviteFlow',
        'useInviteInfo',
        'useIsPairedSession',
        'useLogin',
        'useLoginRelayGuestByDevice',
        'useLoginRelaySocial',
        'useLogoutCloudSession',
        'usePairedCloudCheck',
        'usePairedCloudIds',
        'usePairedCloudNames',
        'usePairingAwareLogout',
        'usePairingRequest',
        'useRegisterUserV2',
        'useRelaySessionUser',
        'useRuntimeProfile',
        'useSessionAuth',
        'useSessionIdentity',
        'useSessionLogout',
        'useSessionSelection',
        'useSessionSignInMethod',
        'useSessionStalenessGuard',
        'useSiteSwitch',
        'useSwitchCloudSession',
        'useUidInCloud',
        'useVerifyAlias',
    ],
    connection: [
        'RELAY_SLOT',
        'RuntimeAuthHost',
        'RuntimeConnectionHost',
        'getRuntimeSocketState',
        'getSlotStatuses',
        'observeSocketRequests',
        'onServerEvent',
        'onServerMessage',
        'reconnectSocket',
        'recoverSocketsOnResume',
        'recoverUnverifiedSockets',
        'useBackgroundClouds',
        'useCloudVerified',
        'useConnectivity',
        'useReclaimOwnedClouds',
        'useRuntimeSocketState',
        'useSlotVerified',
        'useSocketWakeRecovery',
        'useVerifiedClouds',
        'waitUntilVerified',
    ],
    data: [
        'clearLocalCaches',
        'cloudsKeys',
        'createChatOutbox',
        'getAcceptorId',
        'getCacheMetricsSource',
        'getCloudRepositories',
        'globalCacheRefKey',
        'isAcceptedBy',
        'isValidWorkEmail',
        'messageGroupTime',
        'policyEditionQuery',
        'recoverInvitedCloudIfMissing',
        'requestSyncCursorReset',
        'sendChatInCloud',
        'setStateOutboxObserver',
        'syncInvitedCloudName',
        'syncPairedCloudName',
        'useBackfill',
        'useBackfillStatus',
        'useChannelMutations',
        'useChatFeed',
        'useChatMutations',
        'useCloudCatalogRelayResync',
        'useCloudSessionCatalog',
        'useCreatePlace',
        'useGlobalCacheSearch',
        'useImageSendProgress',
        'useInvitedCloudNameSync',
        'useMyProfile',
        'useMyWorkEmail',
        'usePairedCloudNameSync',
        'usePolicyEdition',
        'useRuntimeRepositories',
        'useSaveMyProfile',
        'useSendImages',
        'useSentImagePreviews',
        'useStartDm',
        'useSwitchGuard',
        'useUpdatePlace',
        'waitForCloudSocket',
        'withAcceptor',
    ],
    sync: [
        'fetchRoomFeed',
        'isChannelRefused',
        'listSyncTargets',
        'prefetchRoomFeed',
        'refreshBackgroundClouds',
        'registerSyncTarget',
        'subscribeBackgroundDeltas',
        'subscribeRefusedChannels',
        'updateSyncSnapshot',
        'useChannelSync',
        'useChatSync',
        'usePlaceSync',
    ],
    push: [
        'cloudMarks',
        'deviceToken',
        'kind',
        'localBanner',
        'notifications',
        'tokenRenewal',
        'useDeviceTokenRegistration',
        'useRegisterDeviceTokenMutation',
    ],
    report: ['reportIssue', 'uploadLogBatch'],
    avatar: [
        'AvatarImages',
        'AvatarSaveError',
        'AvatarSource',
        'avatarFieldsOf',
        'avatarFile',
        'avatarImages',
        'configureAvatars',
        'selectedCloudAvatar',
        'uploadPublicImage',
        'uploadedImageAddress',
        'useAvatarImages',
    ],
    settings: [
        'CONFIG_UNLOCK_KEY',
        'clear',
        'encodeValue',
        'get',
        'isInitialized',
        'overriddenSnapshots',
        'set',
        'snapshot',
        'snapshotAll',
        'storageKeyFor',
        'subscribe',
        'useConfigValue',
    ],
};

const REACT_ADDITION = /^(use[A-Z]|Runtime(Auth|Connection)Host$|RuntimeProvider$|AvatarSource$|globalCacheRefKey$)/;

const BOUND_PORTS = ['appShell', 'checkout', 'diagnostics', 'files', 'links', 'media', 'signIn'] as const;

const DOMAIN_VALUES = [
    'ACCOUNT_CHANNEL_SID',
    'CHAT_ATTACHMENT_ACCEPT',
    'CHAT_ATTACHMENT_MAX_BYTES',
    'CHAT_IMAGE_TYPES',
    'IMAGE_MESSAGE_SLOT_MAX',
    'NO_AVATAR',
    'RELAY_CLOUD_ID',
    'RELAY_ORIGIN_CID',
    'accountAvatar',
    'avatarKey',
    'avatarOf',
    'firstAvatar',
    'hasAvatar',
    'recordAvatar',
    'sameAvatar',
    'withoutLegacy',
    'canModifyMessage',
    'channelIdOfChatId',
    'chatAttachmentAccept',
    'chatAttachmentExtension',
    'chatAttachmentFormat',
    'chatAttachmentStoredKind',
    'chatAttachmentSummary',
    'chatGapKey',
    'chatMediaEntries',
    'chatMediaItems',
    'chatNotificationEntries',
    'compareByChatNo',
    'dmPlaceOf',
    'draftAvatar',
    'extractFirstUrl',
    'isChatAttachmentNameTooLong',
    'isCloudDm',
    'isEventChat',
    'isFeedVisible',
    'isInJoinWindow',
    'isInPlaceList',
    'isMentioningViewer',
    'isMessageEdited',
    'isNotifiableChat',
    'isNotifiableMessage',
    'isOwnSystemChat',
    'isPendingUploadSlot',
    'isPreviewableChat',
    'isRelayCloud',
    'isRelayDm',
    'isShellFileRef',
    'isWebhookChat',
    'isWebhookExpired',
    'judgeChatAttachments',
    'judgeChatImages',
    'BULLET_LINE_PATTERN',
    'LIST_MAX_DEPTH',
    'NUMBER_LINE_PATTERN',
    'nestListItems',
    'normalizeListIndent',
    'splitListRuns',
    'miniAppSaveProblemOf',
    'pickPreviewChat',
    'placeOfDmId',
    'pushCloudIdOf',
    'toMentionBody',
    'toPlainPreview',
    'toPlainText',
    'tokenizeMessage',
    'uncoveredIn',
    'uploadSlotKind',
    'walkFeed',
];

describe('@chatic/runtime-react public surface', () => {
    afterEach(() => host.resetForTests());

    it.each(Object.keys(GROUPS))('runtime.%s는 정확히 이 심볼들을 판다', group => {
        const members = api.runtime[group as keyof typeof api.runtime] as Record<string, unknown>;

        expect(Object.keys(members).sort()).toEqual([...GROUPS[group]].sort());
    });

    it('runtime holds these groups, these seven ports and ports(), and nothing else', () => {
        expect(Object.keys(api.runtime).sort()).toEqual([...Object.keys(GROUPS), ...BOUND_PORTS, 'ports'].sort());
    });

    it('publishes runtime and the domain values at the top, and nothing else', () => {
        expect(Object.keys(api).sort()).toEqual(['runtime', ...DOMAIN_VALUES].sort());
    });

    it.each(BOUND_PORTS)('runtime.%s is the very port the entry point published', port => {
        const notifications = { onReceive: () => () => undefined };
        host.publish({
            checkout: { kind: 'none' },
            media: browserMedia(),
            files: { ...browserFiles(), kind: 'shell' },
            links: browserLinks(),
            appShell: { ...browserAppShell(), kind: 'shell', os: 'ios' },
            signIn: { ...browserSignIn(), kind: 'shell', os: 'android' },
            diagnostics: browserDiagnostics(),
            push: { ...browserPush(), kind: 'shell', notifications },
        });

        expect(api.runtime[port]).toBe(host.ports[port]);
        expect(api.runtime.push.kind).toBe('shell');
        expect(api.runtime.push.notifications).toBe(notifications);
        expect(api.runtime.push.deviceToken).toBeNull();
    });

    it('runtime.data publishes the image send options, and sendImages takes them second', () => {
        type SendImages = ReturnType<typeof api.runtime.data.useSendImages>['sendImages'];
        const options: api.runtime.data.SendImagesOptions = { separately: true, content: 'caption' };
        const taken: Parameters<SendImages>[1] = options;

        expect(taken).toEqual({ separately: true, content: 'caption' });
    });

    it('publishes the same top-level names as @chatic/runtime, with its own runtime', () => {
        expect(Object.keys(api).sort()).toEqual(Object.keys(headless).sort());
        for (const name of DOMAIN_VALUES) {
            expect(api[name as keyof typeof api]).toBe(headless[name as keyof typeof headless]);
        }
        expect(api.runtime).not.toBe(headless.runtime);
        expect(Object.keys(api.runtime).sort()).toEqual(Object.keys(headless.runtime).sort());
    });

    it.each(Object.keys(GROUPS))('runtime.%s is the headless group with the same values, plus hooks only', group => {
        const own = api.runtime[group as keyof typeof api.runtime] as Record<string, unknown>;
        const base = headless.runtime[group as keyof typeof headless.runtime] as Record<string, unknown>;

        for (const name of Object.keys(base)) expect(own[name]).toBe(base[name]);
        const added = Object.keys(own).filter(name => !(name in base));
        expect(added.filter(name => !REACT_ADDITION.test(name))).toEqual([]);
    });

    it.each(BOUND_PORTS)('runtime.%s is the headless port', port => {
        host.publish({
            checkout: { kind: 'none' },
            media: browserMedia(),
            files: browserFiles(),
            links: browserLinks(),
            appShell: browserAppShell(),
            signIn: browserSignIn(),
            diagnostics: browserDiagnostics(),
            push: browserPush(),
        });

        expect(api.runtime[port]).toBe(headless.runtime[port]);
    });

    it('runtime.ports is the headless function', () => {
        expect(api.runtime.ports).toBe(headless.runtime.ports);
    });

    it.each(HOST_PORT_NAMES)('runtime.ports().%s is the very port the entry point published', port => {
        const published = browserHostPorts();
        host.publish(published);

        expect(api.runtime.ports()[port]).toBe(host.ports[port]);
        expect(api.runtime.ports()[port]).toBe(published[port]);
    });
});
