import type { CloudDelegationTokenView, UserTokenView } from '@lemoncloud/chatic-backend-api';

import { logger } from '@chatic/logger';

import {
    CloudIdentityChangedError,
    isExchangeInFlight,
    lastAskedAsOf,
    isInviteLoginEntry,
    issueCloudTokens,
    lastIssuedForOf,
    CloudSessionsForgottenError,
    forgetExchangesInFlight,
    reissueCloudTokens,
    resetCloudIdentityRefusals,
    tokensFromInviteLogin,
} from './cloudTokens';

const mockDelegateCloud = jest.fn();
const mockExchangeToken = jest.fn();

const mockGetDelegationToken = jest.fn();
const mockSaveDelegationToken = jest.fn();
const mockGetCloudToken = jest.fn();
const mockSaveCloudToken = jest.fn();
const mockGetCachedCloudTokens = jest.fn();
const mockSetCachedCloudTokens = jest.fn();
const mockGetCredential = jest.fn();
const mockSaveSelectedCloudId = jest.fn();
const mockClearSelectedSite = jest.fn();
const mockSetCloudIdentity = jest.fn();
const mockGetCloudIdentity = jest.fn();
const mockSetDelegateRefusal = jest.fn();
const mockDropDelegateRefusal = jest.fn();

const mockRebuildSessionIdentity = jest.fn();
const mockGetUidInCloud = jest.fn();
const mockNotifySessionStateChanged = jest.fn();
const mockBatch = jest.fn();

jest.mock('./authRepository', () => ({
    authRepositorySource: {
        get: () => ({
            delegateCloud: (...args: unknown[]) => mockDelegateCloud(...args),
            exchangeToken: (...args: unknown[]) => mockExchangeToken(...args),
        }),
    },
}));

jest.mock('@chatic/session/store/stores', () => ({
    cloudStore: {
        getDelegationToken: (...args: unknown[]) => mockGetDelegationToken(...args),
        saveDelegationToken: (...args: unknown[]) => mockSaveDelegationToken(...args),
        getCloudToken: (...args: unknown[]) => mockGetCloudToken(...args),
        saveCloudToken: (...args: unknown[]) => mockSaveCloudToken(...args),
        getCachedCloudTokens: (...args: unknown[]) => mockGetCachedCloudTokens(...args),
        setCachedCloudTokens: (...args: unknown[]) => mockSetCachedCloudTokens(...args),
        getCredential: (...args: unknown[]) => mockGetCredential(...args),
        saveSelectedCloudId: (...args: unknown[]) => mockSaveSelectedCloudId(...args),
        clearSelectedSite: (...args: unknown[]) => mockClearSelectedSite(...args),
        setCloudIdentity: (...args: unknown[]) => mockSetCloudIdentity(...args),
        getCloudIdentity: (...args: unknown[]) => mockGetCloudIdentity(...args),
        getDelegateRefusal: () => null,
        setDelegateRefusal: (...args: unknown[]) => mockSetDelegateRefusal(...args),
        dropDelegateRefusal: (...args: unknown[]) => mockDropDelegateRefusal(...args),
    },
}));

jest.mock('@chatic/session/store', () => ({
    rebuildSessionIdentity: (...args: unknown[]) => mockRebuildSessionIdentity(...args),
    getUidInCloud: (...args: unknown[]) => mockGetUidInCloud(...args),
    sessionSignal: {
        emit: (...args: unknown[]) => mockNotifySessionStateChanged(...args),
        batch: (fn: () => unknown) => {
            mockBatch();
            return fn();
        },
        subscribe: jest.fn(() => () => undefined),
        registerInvalidator: jest.fn(),
    },
}));

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const delegation = (cloudId = 'cloud-1') => ({
    cloudId,
    delegationToken: `delegation-${cloudId}`,
    backend: 'https://cloud.example.com',
    wss: 'wss://cloud.example.com',
});

const cloudToken = (identityToken: string, uid?: string): UserTokenView =>
    ({ uid, Token: { identityToken } }) as unknown as UserTokenView;

beforeEach(() => {
    jest.resetAllMocks();
    resetCloudIdentityRefusals();
    mockDelegateCloud.mockResolvedValue(delegation());
    mockExchangeToken.mockResolvedValue(cloudToken('fresh-identity'));
});

describe('issueCloudTokens', () => {
    it('joins an exchange already in flight for the same cloud instead of starting a second one', async () => {
        let finish: (value: unknown) => void = () => undefined;
        mockDelegateCloud.mockReturnValue(new Promise(resolve => (finish = resolve)));

        const first = issueCloudTokens('cloud-1', { allowCache: false });
        const second = issueCloudTokens('cloud-1', { allowCache: true });
        finish(delegation());

        const [a, b] = await Promise.all([first, second]);
        expect(mockDelegateCloud).toHaveBeenCalledTimes(1);
        expect(mockExchangeToken).toHaveBeenCalledTimes(1);
        expect(b).toBe(a);
    });

    it('keeps nothing from an exchange that was out when the clouds were forgotten, and joins none of it', async () => {
        let finish: (value: unknown) => void = () => undefined;
        mockDelegateCloud.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));

        const old = issueCloudTokens('cloud-1', { allowCache: false });
        forgetExchangesInFlight();
        const fresh = issueCloudTokens('cloud-1', { allowCache: false });
        finish(delegation());

        await expect(old).rejects.toBeInstanceOf(CloudSessionsForgottenError);
        await expect(fresh).resolves.toMatchObject({ cloudToken: { Token: { identityToken: 'fresh-identity' } } });
        expect(mockDelegateCloud).toHaveBeenCalledTimes(2);
        expect(mockSetCachedCloudTokens).toHaveBeenCalledTimes(1);
        expect(isExchangeInFlight('cloud-1')).toBe(false);
    });

    it('runs exchanges for different clouds side by side', async () => {
        mockDelegateCloud.mockImplementation(async (cid: string) => delegation(cid));

        await Promise.all([
            issueCloudTokens('cloud-1', { allowCache: false }),
            issueCloudTokens('cloud-2', { allowCache: false }),
        ]);

        expect(mockDelegateCloud).toHaveBeenCalledTimes(2);
    });

    it('starts a fresh exchange once the previous one settled, even after a failure', async () => {
        mockDelegateCloud.mockRejectedValueOnce(new Error('delegate failed'));

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).rejects.toThrow('delegate failed');
        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockDelegateCloud).toHaveBeenCalledTimes(2);
    });

    it('records a cloud refusal from delegate-cloud against the relay user, and still throws it', async () => {
        mockGetUidInCloud.mockReturnValue('relay-user');
        const refused = Object.assign(new Error('Request failed with status code 403'), {
            response: { status: 403, data: '403 FORBIDDEN - user[u1] has no permission on cloud[cloud-1] @x' },
        });
        mockDelegateCloud.mockRejectedValueOnce(refused);

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).rejects.toBe(refused);

        expect(mockSetDelegateRefusal).toHaveBeenCalledWith('cloud-1', {
            relayUserId: 'relay-user',
            at: expect.any(Number),
        });
        expect(mockExchangeToken).not.toHaveBeenCalled();
    });

    it('drops any refusal for the cloud once delegate-cloud answers', async () => {
        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockDropDelegateRefusal).toHaveBeenCalledWith('cloud-1');
        expect(mockSetDelegateRefusal).not.toHaveBeenCalled();
    });

    it('캐시를 허용하면 유효한 캐시로 두 번의 HTTP 교환을 건너뛴다', async () => {
        mockGetCachedCloudTokens.mockReturnValue({
            delegationToken: delegation(),
            cloudToken: cloudToken('cached-identity'),
        });

        const issued = await issueCloudTokens('cloud-1', { allowCache: true });

        expect(issued.cloudToken.Token?.identityToken).toBe('cached-identity');
        expect(mockDelegateCloud).not.toHaveBeenCalled();
        expect(mockExchangeToken).not.toHaveBeenCalled();
    });

    it('캐시를 금지하면 캐시가 유효해도 새로 발급한다 — 만료가 임박한 사본이 바로 그 캐시다', async () => {
        mockGetCachedCloudTokens.mockReturnValue({
            delegationToken: delegation(),
            cloudToken: cloudToken('cached-identity'),
        });

        const issued = await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockGetCachedCloudTokens).not.toHaveBeenCalled();
        expect(issued.cloudToken.Token?.identityToken).toBe('fresh-identity');
        expect(mockDelegateCloud).toHaveBeenCalledWith('cloud-1');
        expect(mockExchangeToken).toHaveBeenCalledWith({
            baseURL: 'https://cloud.example.com',
            body: { delegationToken: 'delegation-cloud-1' },
        });
    });

    it('새로 발급하면 per-cloud 캐시를 갱신한다 — 캐시가 활성 토큰보다 뒤처지지 않게', async () => {
        mockGetCachedCloudTokens.mockReturnValue(null);

        await issueCloudTokens('cloud-1', { allowCache: true });

        expect(mockSetCachedCloudTokens).toHaveBeenCalledWith('cloud-1', {
            delegationToken: delegation(),
            cloudToken: cloudToken('fresh-identity'),
        });
    });

    it('records the uid the fresh token names for that cloud — the identity outlives the token', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('fresh-identity', 'uid-in-cloud-1'));

        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-1', { uid: 'uid-in-cloud-1' });
    });

    it('falls back to `id` for the uid, as the identity context does', async () => {
        mockExchangeToken.mockResolvedValue({
            id: 'user-id',
            Token: { identityToken: 't' },
        } as unknown as UserTokenView);

        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-1', { uid: 'user-id' });
    });

    it('records no identity for a token with neither uid nor id, rather than an empty one', async () => {
        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockSetCloudIdentity).not.toHaveBeenCalled();
    });

    it('a cache replay records nothing — the identity was recorded when that entry was issued', async () => {
        mockGetCachedCloudTokens.mockReturnValue({
            delegationToken: delegation(),
            cloudToken: cloudToken('cached-identity', 'uid-cached'),
        });

        await issueCloudTokens('cloud-1', { allowCache: true });

        expect(mockSetCloudIdentity).not.toHaveBeenCalled();
    });
});

describe('reissueCloudTokens', () => {
    it('bypasses the cache and re-issues the cloud it is given — the cache holds the lapsing copy', async () => {
        mockGetDelegationToken.mockReturnValue(delegation('committed-cloud'));
        mockGetCachedCloudTokens.mockReturnValue({ delegationToken: delegation(), cloudToken: cloudToken('cached') });

        await reissueCloudTokens('committed-cloud');

        expect(mockGetCachedCloudTokens).not.toHaveBeenCalled();
        expect(mockDelegateCloud).toHaveBeenCalledWith('committed-cloud');
    });

    it('commits into the session store when the cloud is the committed one, merging the stored view', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockGetCloudToken.mockReturnValue({
            Token: { identityToken: 'old-identity' },
            name: 'kept-name',
        } as unknown as UserTokenView);

        await reissueCloudTokens('cloud-1');

        expect(mockSaveDelegationToken).toHaveBeenCalledWith(delegation());
        expect(mockSaveCloudToken).toHaveBeenCalledWith({
            Token: { identityToken: 'fresh-identity' },
            name: 'kept-name',
        });
    });

    it("replaces, not merges, a committed invite entry, and drops the invitee's selected place", async () => {
        mockGetDelegationToken.mockReturnValue({ ...delegation(), delegationToken: '' });
        mockGetCloudToken.mockReturnValue({
            Token: { identityToken: 'invitee-identity' },
            $user: { id: 'invitee', userRole: 'member' },
        } as unknown as UserTokenView);

        await reissueCloudTokens('cloud-1');

        expect(mockSaveDelegationToken).toHaveBeenCalledWith(delegation());
        expect(mockSaveCloudToken).toHaveBeenCalledWith({ Token: { identityToken: 'fresh-identity' } });
        expect(mockClearSelectedSite).toHaveBeenCalledTimes(1);
        expect(mockSaveSelectedCloudId).not.toHaveBeenCalled();
    });

    it("replaces a committed token that names another user — a guest's issue renewed before the sign-in", async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockGetCloudToken.mockReturnValue({
            uid: 'guest-uid',
            Token: { identityToken: 'guest-identity' },
            $user: { id: 'guest-uid', userRole: 'member' },
        } as unknown as UserTokenView);
        mockExchangeToken.mockResolvedValue(cloudToken('owner-identity', 'owner-uid'));

        await reissueCloudTokens('cloud-1');

        expect(mockSaveCloudToken).toHaveBeenCalledWith(cloudToken('owner-identity', 'owner-uid'));
        expect(mockClearSelectedSite).toHaveBeenCalledTimes(1);
    });

    it('merges a committed token that names the same user, and keeps its place', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockGetCloudToken.mockReturnValue({
            uid: 'owner-uid',
            Token: { identityToken: 'old-identity' },
            name: 'kept-name',
        } as unknown as UserTokenView);
        mockExchangeToken.mockResolvedValue(cloudToken('fresh-identity', 'owner-uid'));

        await reissueCloudTokens('cloud-1');

        expect(mockSaveCloudToken).toHaveBeenCalledWith({
            uid: 'owner-uid',
            Token: { identityToken: 'fresh-identity' },
            name: 'kept-name',
        });
        expect(mockClearSelectedSite).not.toHaveBeenCalled();
    });

    it('merges when either side names no uid — there is nothing to tell the two users apart by', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockGetCloudToken.mockReturnValue({
            Token: { identityToken: 'old-identity' },
            name: 'kept-name',
        } as unknown as UserTokenView);
        mockExchangeToken.mockResolvedValue(cloudToken('fresh-identity', 'owner-uid'));

        await reissueCloudTokens('cloud-1');

        expect(mockSaveCloudToken).toHaveBeenCalledWith(expect.objectContaining({ name: 'kept-name' }));
        expect(mockClearSelectedSite).not.toHaveBeenCalled();
    });

    it('선택 상태(cid·sid·place order)는 건드리지 않는다 — 사용자는 아무 데도 이동하지 않았다', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());

        await reissueCloudTokens('cloud-1');

        expect(mockSaveSelectedCloudId).not.toHaveBeenCalled();
        expect(mockClearSelectedSite).not.toHaveBeenCalled();
    });

    it('커밋 후 identity를 재파생하고, 재발급 전체가 한 번의 관측 가능한 변화다', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());

        await reissueCloudTokens('cloud-1');

        expect(mockRebuildSessionIdentity).toHaveBeenCalled();
        expect(mockBatch).toHaveBeenCalledTimes(1);
    });

    it('a cloud that is NOT committed lands in the cache only — the store belongs to another cloud', async () => {
        mockGetDelegationToken.mockReturnValue(delegation('committed-cloud'));
        mockDelegateCloud.mockResolvedValue(delegation('other-cloud'));

        const issued = await reissueCloudTokens('other-cloud');

        expect(issued.cloudToken.Token?.identityToken).toBe('fresh-identity');
        expect(mockSetCachedCloudTokens).toHaveBeenCalledWith('other-cloud', {
            delegationToken: delegation('other-cloud'),
            cloudToken: cloudToken('fresh-identity'),
        });
        expect(mockSaveDelegationToken).not.toHaveBeenCalled();
        expect(mockSaveCloudToken).not.toHaveBeenCalled();
        expect(mockRebuildSessionIdentity).not.toHaveBeenCalled();
        expect(mockBatch).not.toHaveBeenCalled();
    });

    it('decides "committed" at write time — a switch away during the exchange keeps the store untouched', async () => {
        mockGetDelegationToken.mockReturnValue(delegation('cloud-1'));
        mockDelegateCloud.mockImplementation(async () => {
            mockGetDelegationToken.mockReturnValue(delegation('cloud-2'));
            return delegation('cloud-1');
        });

        await reissueCloudTokens('cloud-1');

        expect(mockSetCachedCloudTokens).toHaveBeenCalledWith('cloud-1', expect.anything());
        expect(mockSaveCloudToken).not.toHaveBeenCalled();
    });

    it('교환 실패는 던진다 — 재시도 여부는 호출자가 결정한다', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockDelegateCloud.mockRejectedValue(new Error('403'));

        await expect(reissueCloudTokens('cloud-1')).rejects.toThrow('403');
        expect(mockSaveCloudToken).not.toHaveBeenCalled();
    });
});

describe('identity guard', () => {
    beforeEach(() => {
        mockGetCloudIdentity.mockImplementation((cloudId: string) =>
            cloudId === 'cloud-1' ? { uid: 'invitee-uid' } : null
        );
    });

    it('refuses an issue that names a different user than the one recorded for the cloud', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));

        const issued = issueCloudTokens('cloud-1', { allowCache: false });

        await expect(issued).rejects.toBeInstanceOf(CloudIdentityChangedError);
        await expect(issued).rejects.toMatchObject({
            cloudId: 'cloud-1',
            recordedUid: 'invitee-uid',
            issuedUid: 'new-empty-uid',
        });
        expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('writes nothing when it refuses — the cache and the identity map keep the recorded user', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));

        await issueCloudTokens('cloud-1', { allowCache: false }).catch(() => undefined);

        expect(mockSetCachedCloudTokens).not.toHaveBeenCalled();
        expect(mockSetCloudIdentity).not.toHaveBeenCalled();
        expect(lastIssuedForOf('cloud-1')).toBeUndefined();
    });

    it('leaves the committed session untouched when a renewal is refused', async () => {
        mockGetDelegationToken.mockReturnValue(delegation());
        mockGetCloudToken.mockReturnValue(cloudToken('invitee-identity', 'invitee-uid'));
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));

        await expect(reissueCloudTokens('cloud-1')).rejects.toBeInstanceOf(CloudIdentityChangedError);

        expect(mockSaveDelegationToken).not.toHaveBeenCalled();
        expect(mockSaveCloudToken).not.toHaveBeenCalled();
        expect(mockClearSelectedSite).not.toHaveBeenCalled();
    });

    it('lets an owner token through — the owned-cloud reclaim is the change that is meant to happen', async () => {
        const owner = { ...cloudToken('owner-identity', 'owner-uid'), userRole: 'owner' } as UserTokenView;
        mockExchangeToken.mockResolvedValue(owner);

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).resolves.toMatchObject({ cloudToken: owner });

        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-1', { uid: 'owner-uid' });
    });

    it('reads the owner role off `$user` too', async () => {
        const owner = {
            ...cloudToken('owner-identity', 'owner-uid'),
            $user: { userRole: 'owner' },
        } as unknown as UserTokenView;
        mockExchangeToken.mockResolvedValue(owner);

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).resolves.toMatchObject({ cloudToken: owner });
    });

    it('does not take a member role for an owner', async () => {
        const member = { ...cloudToken('member-identity', 'other-uid'), userRole: 'user' } as UserTokenView;
        mockExchangeToken.mockResolvedValue(member);

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).rejects.toBeInstanceOf(
            CloudIdentityChangedError
        );
    });

    it('takes a renewal that names the recorded user', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('renewed-identity', 'invitee-uid'));

        await issueCloudTokens('cloud-1', { allowCache: false });

        expect(mockSetCachedCloudTokens).toHaveBeenCalledTimes(1);
        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-1', { uid: 'invitee-uid' });
    });

    it('takes any answer for a cloud with no recorded user — a first entry has nobody to keep', async () => {
        mockDelegateCloud.mockResolvedValue(delegation('cloud-2'));
        mockExchangeToken.mockResolvedValue(cloudToken('first-identity', 'first-uid'));

        await issueCloudTokens('cloud-2', { allowCache: false });

        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-2', { uid: 'first-uid' });
    });

    it('answers a repeat from the refusal it already saw, without asking the server again', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));
        await issueCloudTokens('cloud-1', { allowCache: false }).catch(() => undefined);
        mockDelegateCloud.mockClear();
        mockExchangeToken.mockClear();

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).rejects.toMatchObject({
            recordedUid: 'invitee-uid',
            issuedUid: 'new-empty-uid',
        });

        expect(mockDelegateCloud).not.toHaveBeenCalled();
        expect(mockExchangeToken).not.toHaveBeenCalled();
    });

    it('asks the server again once the recorded uid has moved — a re-accept or a pairing changed it', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));
        await issueCloudTokens('cloud-1', { allowCache: false }).catch(() => undefined);
        mockGetCloudIdentity.mockReturnValue(null);
        mockDelegateCloud.mockClear();

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).resolves.toBeDefined();

        expect(mockDelegateCloud).toHaveBeenCalledTimes(1);
        expect(mockSetCloudIdentity).toHaveBeenCalledWith('cloud-1', { uid: 'new-empty-uid' });
    });

    it("asks the server again for an account that signed in after the guest's refusal", async () => {
        mockGetUidInCloud.mockReturnValue('guest-1');
        mockExchangeToken.mockResolvedValue(cloudToken('stranger-identity', 'new-empty-uid'));
        await issueCloudTokens('cloud-1', { allowCache: false }).catch(() => undefined);
        expect(lastAskedAsOf('cloud-1')).toBe('guest-1');
        mockDelegateCloud.mockClear();

        mockGetUidInCloud.mockReturnValue('account-1');
        mockExchangeToken.mockResolvedValue({
            ...cloudToken('owner-identity', 'owner-uid'),
            userRole: 'owner',
        } as unknown as UserTokenView);

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).resolves.toMatchObject({
            cloudToken: { uid: 'owner-uid' },
        });
        expect(mockDelegateCloud).toHaveBeenCalledTimes(1);
        expect(lastAskedAsOf('cloud-1')).toBe('account-1');
    });

    it('takes an answer that names no uid — there is nothing to compare it with', async () => {
        mockExchangeToken.mockResolvedValue(cloudToken('no-uid-identity'));

        await expect(issueCloudTokens('cloud-1', { allowCache: false })).resolves.toBeDefined();
        expect(mockSetCachedCloudTokens).toHaveBeenCalledTimes(1);
    });
});

describe('tokensFromInviteLogin', () => {
    const answer = (credential?: { Expiration?: string }) =>
        ({ id: 'invitee', Token: { identityToken: 'invitee-identity', credential } }) as unknown as UserTokenView;
    const endpoints = { backend: 'https://cloud.example.com', wss: 'wss://cloud.example.com' };

    it('assembles a committable entry from the answer and the invite endpoints, with no delegation JWT', () => {
        const expiration = new Date(Date.now() + 60 * 60_000).toISOString();
        const cloudToken = answer({ Expiration: expiration });

        const tokens = tokensFromInviteLogin('cloud-1', { cloudToken, ...endpoints });

        expect(tokens).toEqual({
            delegationToken: {
                delegationToken: '',
                cloudId: 'cloud-1',
                backend: 'https://cloud.example.com',
                wss: 'wss://cloud.example.com',
                expiredAt: expect.any(Number),
            },
            cloudToken,
        });
        expect(Math.abs((tokens?.delegationToken.expiredAt ?? 0) - Date.parse(expiration))).toBeLessThan(1000);
    });

    it('keeps an answer with no measurable credential, at expiredAt 0', () => {
        expect(
            tokensFromInviteLogin('cloud-1', { cloudToken: answer(), ...endpoints })?.delegationToken.expiredAt
        ).toBe(0);
    });

    it('cannot enter with an answer that has no identity token, or without both endpoints', () => {
        const noIdentity = { id: 'invitee', Token: {} } as unknown as UserTokenView;
        expect(tokensFromInviteLogin('cloud-1', { cloudToken: noIdentity, ...endpoints })).toBeNull();
        expect(tokensFromInviteLogin('cloud-1', { cloudToken: answer(), backend: endpoints.backend })).toBeNull();
        expect(tokensFromInviteLogin('cloud-1', { cloudToken: answer(), wss: endpoints.wss })).toBeNull();
        expect(tokensFromInviteLogin('', { cloudToken: answer(), ...endpoints })).toBeNull();
    });
});

describe('isInviteLoginEntry', () => {
    it('recognises the delegation half an invite login entry is assembled with', () => {
        const cloudToken = {
            id: 'invitee',
            Token: { identityToken: 'invitee-identity' },
        } as unknown as UserTokenView;
        const tokens = tokensFromInviteLogin('cloud-1', {
            cloudToken,
            backend: 'https://cloud.example.com',
            wss: 'wss://cloud.example.com',
        });

        expect(tokens).not.toBeNull();
        expect(isInviteLoginEntry(tokens?.delegationToken)).toBe(true);
    });

    it('does not take a delegate-cloud issue, or nothing at all, for one', () => {
        expect(isInviteLoginEntry({ cloudId: 'cloud-1', delegationToken: 'signed.jwt', expiredAt: 0 })).toBe(false);
        expect(isInviteLoginEntry({ cloudId: 'cloud-1' } as unknown as CloudDelegationTokenView)).toBe(false);
        expect(isInviteLoginEntry(null)).toBe(false);
        expect(isInviteLoginEntry(undefined)).toBe(false);
    });
});

describe('exchange attribution', () => {
    it('records the relay user an exchange was asked as, read when it started', async () => {
        mockGetUidInCloud.mockReturnValue('guest-1');
        let answer!: () => void;
        mockDelegateCloud.mockImplementation(
            () => new Promise(resolve => (answer = () => resolve(delegation('attributed-1'))))
        );

        const issuing = issueCloudTokens('attributed-1', { allowCache: false });
        expect(isExchangeInFlight('attributed-1')).toBe(true);
        mockGetUidInCloud.mockReturnValue('account-1');
        answer();
        await issuing;

        expect(isExchangeInFlight('attributed-1')).toBe(false);
        expect(lastIssuedForOf('attributed-1')).toBe('guest-1');
        expect(mockGetUidInCloud).toHaveBeenCalledWith('default');
    });

    it('knows nothing of a cloud no exchange finished for, a failed one included', async () => {
        mockDelegateCloud.mockRejectedValue(new Error('403'));

        await expect(issueCloudTokens('attributed-2', { allowCache: false })).rejects.toThrow('403');

        expect(lastIssuedForOf('attributed-2')).toBeUndefined();
        expect(isExchangeInFlight('attributed-2')).toBe(false);
    });

    it('a cache replay attributes nothing — no exchange ran', async () => {
        mockGetCachedCloudTokens.mockReturnValue({ delegationToken: delegation(), cloudToken: cloudToken('cached') });

        await issueCloudTokens('attributed-3', { allowCache: true });

        expect(lastIssuedForOf('attributed-3')).toBeUndefined();
    });
});
