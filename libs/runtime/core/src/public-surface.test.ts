import { HOST_PORT_NAMES, host } from './api';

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
    ],
    connection: [
        'RELAY_SLOT',
        'getRuntimeSocketState',
        'getSlotStatuses',
        'observeSocketRequests',
        'onServerEvent',
        'onServerMessage',
        'reconnectSocket',
        'recoverSocketsOnResume',
        'recoverUnverifiedSockets',
        'waitUntilVerified',
    ],
    data: [
        'clearLocalCaches',
        'cloudsKeys',
        'createChatOutbox',
        'getAcceptorId',
        'getCacheMetricsSource',
        'getCloudRepositories',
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
    ],
    push: ['cloudMarks', 'deviceToken', 'kind', 'localBanner', 'notifications', 'tokenRenewal'],
    report: ['reportIssue', 'uploadLogBatch'],
    avatar: [
        'AvatarImages',
        'AvatarSaveError',
        'avatarFieldsOf',
        'avatarFile',
        'avatarImages',
        'configureAvatars',
        'selectedCloudAvatar',
        'uploadPublicImage',
        'uploadedImageAddress',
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
    ],
};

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
    'draftAvatar',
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

describe('@chatic/runtime public surface (headless)', () => {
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

    it.each(HOST_PORT_NAMES)('runtime.ports().%s is the very port the entry point published', port => {
        const published = browserHostPorts();
        host.publish(published);

        expect(api.runtime.ports()[port]).toBe(host.ports[port]);
        expect(api.runtime.ports()[port]).toBe(published[port]);
    });

    it('runtime.ports() holds every host port and nothing else', () => {
        host.publish(browserHostPorts());

        expect(Object.keys(api.runtime.ports()).sort()).toEqual([...HOST_PORT_NAMES].sort());
    });

    it('runtime.ports() throws before the entry point publishes', () => {
        expect(() => api.runtime.ports()).toThrow('published them (host.publish)');
    });

    it('holds no hook and no component', () => {
        const reactNames = Object.keys(GROUPS)
            .flatMap(group => Object.keys(api.runtime[group as keyof typeof api.runtime] as object))
            .filter(name => /^use[A-Z]/.test(name) || /Host$/.test(name));

        expect(reactNames).toEqual([]);
    });
});
