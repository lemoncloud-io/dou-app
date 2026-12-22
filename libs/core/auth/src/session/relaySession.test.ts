import { authPlatform } from '../platform';
import { fakeAuthPorts } from '../testing/platform';
import type { UserTokenView } from '@lemoncloud/chatic-backend-api';

import { MemoryStore } from '@chatic/storage-memory';
import { NativeSecureStore } from '@chatic/storage-vault-bridge';
import { sessionStores } from '@chatic/session/store/ports';

import { createCredentialsByProvider, relaySession } from './relaySession';
import { signInMethod } from './signInMethod';
import { signedOutAppKeys } from './storage/signedOutAppKeys.util';

const mockExchangeOAuthCode = jest.fn();
const mockVerifyOAuthCode = jest.fn();
const mockLoginRelayRequest = jest.fn();
const mockRegisterDevice = jest.fn();
const mockVerifyNativeAppToken = jest.fn();

const mockHasStoredRelaySession = jest.fn();
const mockGetRelayToken = jest.fn();
jest.mock('./relayCredentialProbe', () => ({
    relayCredentialProbe: { hasSession: () => mockHasStoredRelaySession() },
}));

const mockGetSelectedCloudId = jest.fn();
const mockGetSelectedSiteId = jest.fn();
const mockGetIdentityToken = jest.fn();
const mockGetBackend = jest.fn();
const mockGetWss = jest.fn();

const mockRelaySaveRelayToken = jest.fn();
const mockCloudClear = jest.fn();

const mockGetActiveServerContext = jest.fn();

const mockIdentitySetDelegatorId = jest.fn();
const mockIdentitySetDeviceId = jest.fn();

const mockSetSessionIdentityState = jest.fn();
const mockSetSessionAuthenticated = jest.fn();

const mockGetCloudSessionSnapshot = jest.fn();
const mockNotifySessionStateChanged = jest.fn();
const mockLoggerWarn = jest.fn();

jest.mock('./authRepository', () => ({
    authRepositorySource: {
        get: () => ({
            delegateCloud: jest.fn(),
            exchangeToken: jest.fn(),
            login: (...args: unknown[]) => mockLoginRelayRequest(...args),
            registerDevice: (...args: unknown[]) => mockRegisterDevice(...args),
            verifyNativeToken: (...args: unknown[]) => mockVerifyNativeAppToken(...args),
            exchangeCode: (...args: unknown[]) => mockExchangeOAuthCode(...args),
            verifyOAuthCode: (...args: unknown[]) => mockVerifyOAuthCode(...args),
        }),
    },
}));

jest.mock('@chatic/session/store/stores', () => ({
    cloudStore: {
        saveDelegationToken: jest.fn(),
        getDelegationToken: jest.fn(),
        saveCloudToken: jest.fn(),
        getCloudToken: jest.fn(),
        getCachedCloudTokens: jest.fn(),
        setCachedCloudTokens: jest.fn(),
        saveSelectedCloudId: jest.fn(),
        getSelectedCloudId: (...args: unknown[]) => mockGetSelectedCloudId(...args),
        saveSelectedSiteId: jest.fn(),
        getSelectedSiteId: (...args: unknown[]) => mockGetSelectedSiteId(...args),
        clearSelectedSite: jest.fn(),
        clearDelegationToken: jest.fn(),
        clearSession: (...args: unknown[]) => mockCloudClear('clearSession', ...args),
        clearCachedCloudTokens: (...args: unknown[]) => mockCloudClear('clearCachedCloudTokens', ...args),
        clearCloudIdentities: (...args: unknown[]) => mockCloudClear('clearCloudIdentities', ...args),
        clearRecentClouds: (...args: unknown[]) => mockCloudClear('clearRecentClouds', ...args),
        clearReclaimedClouds: (...args: unknown[]) => mockCloudClear('clearReclaimedClouds', ...args),
        clearDelegateRefusals: (...args: unknown[]) => mockCloudClear('clearDelegateRefusals', ...args),
        getIdentityToken: (...args: unknown[]) => mockGetIdentityToken(...args),
        getBackend: (...args: unknown[]) => mockGetBackend(...args),
        getWss: (...args: unknown[]) => mockGetWss(...args),
    },
    identityStore: {
        setDelegatorId: (...args: unknown[]) => mockIdentitySetDelegatorId(...args),
        setDeviceId: (...args: unknown[]) => mockIdentitySetDeviceId(...args),
    },
    relayStore: {
        clearSelectedSite: jest.fn(),
        saveRelayToken: (...args: unknown[]) => mockRelaySaveRelayToken(...args),
        getRelayToken: (...args: unknown[]) => mockGetRelayToken(...args),
        getIdentityToken: jest.fn(),
    },
}));

jest.mock('@chatic/session/store', () => ({
    getCloudSessionSnapshot: (...args: unknown[]) => mockGetCloudSessionSnapshot(...args),
    getActiveServerContext: (...args: unknown[]) => mockGetActiveServerContext(...args),
    setSessionIdentityState: (...args: unknown[]) => mockSetSessionIdentityState(...args),
    setSessionAuthenticated: (...args: unknown[]) => mockSetSessionAuthenticated(...args),
    setSelectedSiteId: jest.fn(),
    getSelectedSiteId: (...args: unknown[]) => mockGetSelectedSiteId(...args),
    clearRelaySession: jest.fn(),
    rebuildSessionIdentity: jest.fn(),
    sessionSignal: {
        emit: (...args: unknown[]) => mockNotifySessionStateChanged(...args),
        batch: (fn: () => unknown) => fn(),
        subscribe: jest.fn(() => () => undefined),
        registerInvalidator: jest.fn(),
    },
}));

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: {
        debug: jest.fn(),
        info: jest.fn(),
        error: jest.fn(),
        warn: (...args: unknown[]) => mockLoggerWarn(...args),
    },
}));

const mockResetRelayRefreshCoalescing = jest.fn();
jest.mock('../socket/requestRelaySessionRefresh', () => ({
    ...jest.requireActual('../socket/requestRelaySessionRefresh'),
    resetRelayRefreshCoalescing: () => mockResetRelayRefreshCoalescing(),
}));

const mockPairedCloudsClear = jest.fn();
jest.mock('../pairing/pairedClouds', () => ({ pairedClouds: { clear: () => mockPairedCloudsClear() } }));

beforeEach(() => authPlatform.configure(fakeAuthPorts()));

describe('session/auth/relaySession', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        localStorage.clear();
        sessionStores.configure({ secret: new MemoryStore(), plain: new MemoryStore() });

        mockGetSelectedCloudId.mockReturnValue('default');
        mockGetSelectedSiteId.mockReturnValue(null);
        mockGetCloudSessionSnapshot.mockReturnValue({
            cloudId: 'cloud-1',
            siteId: 'site-1',
            identityToken: 'identity-token',
            backend: 'https://cloud.example.com',
            wss: 'wss://cloud.example.com',
        });
        mockGetIdentityToken.mockReturnValue('identity-token');
        mockGetBackend.mockReturnValue('https://cloud.example.com');
        mockGetWss.mockReturnValue('wss://cloud.example.com');
    });

    it('initializes relay session and updates runtime state from the read-only session probe', async () => {
        mockHasStoredRelaySession.mockReturnValue(true);

        await relaySession.initialize();

        expect(mockSetSessionIdentityState).toHaveBeenNthCalledWith(1, {
            isInitialized: false,
            error: null,
        });
        expect(mockHasStoredRelaySession).toHaveBeenCalledTimes(1);
        expect(mockSetSessionIdentityState).toHaveBeenNthCalledWith(2, {
            isInitialized: true,
            isAuthenticated: true,
        });
    });

    it('reports unauthenticated when no relay session is stored (guest boot)', async () => {
        mockHasStoredRelaySession.mockReturnValue(false);

        await relaySession.initialize();

        expect(mockSetSessionIdentityState).toHaveBeenNthCalledWith(2, {
            isInitialized: true,
            isAuthenticated: false,
        });
    });

    it('creates a relay guest session from device login', async () => {
        const tokenView = {
            Token: { identityToken: 'relay-token' },
            uid: 'guest-1',
            $user: { userRole: 'guest', name: 'Guest' },
        } as unknown as UserTokenView;
        mockRegisterDevice.mockResolvedValue(tokenView);

        const result = await relaySession.loginGuestByDevice('device-1');

        expect(result).toBe(tokenView);
        expect(mockIdentitySetDeviceId).toHaveBeenCalledWith('device-1');
        expect(mockIdentitySetDelegatorId).toHaveBeenCalledWith('guest-1');
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
    });

    it('applies social relay login and provider state', async () => {
        const tokenView = {
            Token: { identityToken: 'relay-token' },
            uid: 'user-1',
            $user: { userRole: 'user', name: 'User' },
        } as unknown as UserTokenView;
        mockVerifyNativeAppToken.mockResolvedValue(tokenView);

        await relaySession.loginBySocialToken({
            body: { accessToken: 'token' } as never,
            provider: 'google' as never,
        });

        expect(mockVerifyNativeAppToken).toHaveBeenCalledWith({ accessToken: 'token' });
        expect(mockIdentitySetDelegatorId).not.toHaveBeenCalled();
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
    });

    it('loginRelayByToken은 발급된 토큰 뷰를 그대로 커밋하고 delegatorId는 건드리지 않는다 (소켓 verify-hash-alias 로그인)', async () => {
        const tokenView = {
            Token: { identityToken: 'main-user-token' },
            uid: 'user-2',
            $auth: { id: 'auth-2' },
            $user: { userRole: 'user', name: 'Main' },
        } as unknown as UserTokenView;

        const result = await relaySession.loginByToken(tokenView);

        expect(result).toBe(tokenView);
        expect(mockRelaySaveRelayToken).toHaveBeenCalledWith(tokenView);
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
        expect(mockVerifyNativeAppToken).not.toHaveBeenCalled();
        expect(mockLoginRelayRequest).not.toHaveBeenCalled();
        expect(mockIdentitySetDelegatorId).not.toHaveBeenCalled();
    });

    it('logs into relay with the generic relay login endpoint', async () => {
        const tokenView = {
            Token: { identityToken: 'relay-token' },
            uid: 'user-2',
            $user: { userRole: 'user', name: 'Relay User' },
        } as unknown as UserTokenView;
        mockLoginRelayRequest.mockResolvedValue(tokenView);

        const result = await relaySession.loginUser({
            body: { loginId: 'user@example.com', password: 'pw' } as never,
            email: true,
        });

        expect(result).toBe(tokenView);
        expect(mockLoginRelayRequest).toHaveBeenCalledWith({ loginId: 'user@example.com', password: 'pw' }, true);
        expect(mockIdentitySetDelegatorId).not.toHaveBeenCalled();
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
    });

    it('OAuth 교환이 세션을 커밋한다 — 자격증명·relay 토큰·인증 플래그', async () => {
        const view = {
            id: 'user-1',
            $auth: { id: 'auth-1' },
            Token: { identityToken: 'jwt-1' },
        } as unknown as UserTokenView;
        mockExchangeOAuthCode.mockResolvedValue(view);

        await createCredentialsByProvider('google', 'code-1');

        expect(mockExchangeOAuthCode).toHaveBeenCalledWith({ provider: 'google', code: 'code-1' });
        expect(mockRelaySaveRelayToken).toHaveBeenCalledWith(view);
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
    });

    it('교환 응답에 $auth.id가 없으면 경고한다 — 릴레이 소켓이 등록하지 못한다', async () => {
        mockExchangeOAuthCode.mockResolvedValue({ id: 'user-1', Token: { identityToken: 'jwt-1' } } as never);

        await createCredentialsByProvider('google', 'code-1');

        expect(mockLoggerWarn).toHaveBeenCalledWith(
            'AUTH',
            expect.stringContaining('$auth.id'),
            expect.objectContaining({ data: { provider: 'google' } })
        );
    });

    it('linkCurrentSession exchanges through verify-oauth-code and commits the session', async () => {
        const view = {
            id: 'user-1',
            $auth: { id: 'auth-1' },
            Token: { identityToken: 'jwt-1' },
        } as unknown as UserTokenView;
        mockVerifyOAuthCode.mockResolvedValue(view);

        await createCredentialsByProvider('google', 'code-1', { linkCurrentSession: true });

        expect(mockVerifyOAuthCode).toHaveBeenCalledWith({ provider: 'google', code: 'code-1' });
        expect(mockExchangeOAuthCode).not.toHaveBeenCalled();
        expect(mockRelaySaveRelayToken).toHaveBeenCalledWith(view);
        expect(mockSetSessionAuthenticated).toHaveBeenCalledWith(true);
    });

    it('without linkCurrentSession the exchange stays on the code endpoint', async () => {
        mockExchangeOAuthCode.mockResolvedValue({ id: 'user-1', $auth: { id: 'a' }, Token: { identityToken: 'j' } });

        await createCredentialsByProvider('google', 'code-1');

        expect(mockVerifyOAuthCode).not.toHaveBeenCalled();
    });

    it('a rejected linked exchange leaves the stored session alone', async () => {
        mockVerifyOAuthCode.mockRejectedValue(Object.assign(new Error('expired'), { status: 400 }));

        await expect(createCredentialsByProvider('google', 'code-1', { linkCurrentSession: true })).rejects.toThrow(
            'expired'
        );

        expect(mockRelaySaveRelayToken).not.toHaveBeenCalled();
    });

    describe('the method this sign-in used', () => {
        const view = { Token: { identityToken: 'relay-token' }, uid: 'user-1' } as unknown as UserTokenView;

        it.each(['google', 'apple'] as const)('records %s from a native social sign-in', async provider => {
            mockVerifyNativeAppToken.mockResolvedValue(view);

            await relaySession.loginBySocialToken({ body: { accessToken: 'token' } as never, provider });

            expect(signInMethod.read()).toBe(provider);
        });

        it.each([true, undefined])('records email from the email and password login (email flag %s)', async email => {
            mockLoginRelayRequest.mockResolvedValue(view);
            signInMethod.record('phone');

            await relaySession.loginUser({ body: { uid: 'a@b.c', pwd: 'pw' } as never, email });

            expect(signInMethod.read()).toBe('email');
        });

        it('records the provider of an OAuth code sign-in, but not of a code that links this session', async () => {
            mockExchangeOAuthCode.mockResolvedValue({ ...view, $auth: { id: 'auth-1' } });

            await relaySession.loginByOAuthCode('apple', 'code-1');
            expect(signInMethod.read()).toBe('apple');

            signInMethod.record('phone');
            mockVerifyOAuthCode.mockResolvedValue({ ...view, $auth: { id: 'auth-1' } });
            await relaySession.loginByOAuthCode('google', 'code-2', { linkCurrentSession: true });
            expect(signInMethod.read()).toBe('phone');
        });

        it('forgets the method for a guest device login and at logout', async () => {
            signInMethod.record('email');
            mockRegisterDevice.mockResolvedValue(view);
            await relaySession.loginGuestByDevice('device-1');
            expect(signInMethod.read()).toBeNull();

            signInMethod.record('google');
            await relaySession.clearAndRedirect();
            expect(signInMethod.read()).toBeNull();
        });
    });

    describe('where the ended session goes', () => {
        const leaveToHome = jest.fn();

        beforeEach(() => {
            leaveToHome.mockReset();
            authPlatform.configure(
                fakeAuthPorts({
                    currentSearch: () => '?code=c-1&provider=google&_wss=wss%3A%2F%2Fw&other=x',
                    leaveToHome,
                })
            );
        });

        it('leaves for home through the platform, carrying logout=1 and nothing of the old address', async () => {
            await relaySession.clearAndRedirect();

            expect(leaveToHome).toHaveBeenCalledTimes(1);
            expect(leaveToHome.mock.calls[0][0].toString()).toBe('logout=1');
        });

        it('with preserveUrl, keeps the sign-in parameters of the address the app was opened with', async () => {
            await relaySession.clearAndRedirect({ preserveUrl: true });

            expect(leaveToHome.mock.calls[0][0].toString()).toBe(
                'code=c-1&provider=google&_wss=wss%3A%2F%2Fw&logout=1'
            );
        });
    });

    it('the full teardown ends the account in every cloud — tokens, uids, recent order and reclaims all go', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        await relaySession.clearAndRedirect();

        const cleared = mockCloudClear.mock.calls.map(([name]) => name);
        expect(cleared).toEqual(
            expect.arrayContaining([
                'clearSession',
                'clearCachedCloudTokens',
                'clearCloudIdentities',
                'clearRecentClouds',
                'clearReclaimedClouds',
                'clearDelegateRefusals',
            ])
        );
        expect(mockPairedCloudsClear).toHaveBeenCalled();
        consoleError.mockRestore();
    });

    it('forgets the memoised relay refresh verdict, so the next session renews for itself', async () => {
        await relaySession.clearAndRedirect();

        expect(mockResetRelayRefreshCoalescing).toHaveBeenCalledTimes(1);
    });

    describe('the device vault at logout', () => {
        const vaultWith = (clearOk: boolean) => {
            const vault: Record<string, string> = { 'chatic-relay-token': 'r' };
            const store = new NativeSecureStore({
                fallback: new MemoryStore(),
                channel: {
                    read: async () => ({ status: 'available', values: { ...vault } }),
                    save: async () => true,
                    clear: async () => {
                        if (clearOk) Object.keys(vault).forEach(key => delete vault[key]);
                        return clearOk;
                    },
                },
            });
            return { store, vault };
        };

        afterEach(() => sessionStores.configure({ secret: new MemoryStore(), plain: new MemoryStore() }));

        it('is emptied, and the shell has confirmed it, before the page leaves', async () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const { store, vault } = vaultWith(true);
            await store.hydrate();
            const plain = new MemoryStore();
            plain.set('@chatic/web.log.pending.tab-1', '[]');
            sessionStores.configure({ secret: store, plain });
            signedOutAppKeys.register(['@chatic/web.log.']);

            await relaySession.clearAndRedirect();

            expect(vault).toEqual({});
            expect(plain.get('chatic-secret-logout-pending')).toBeNull();
            expect(plain.get('@chatic/web.log.pending.tab-1')).toBeNull();
            consoleError.mockRestore();
        });

        it('leaves the marker for the next boot when the shell does not confirm', async () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const { store } = vaultWith(false);
            await store.hydrate();
            const plain = new MemoryStore();
            sessionStores.configure({ secret: store, plain });

            await relaySession.clearAndRedirect();

            expect(plain.get('chatic-secret-logout-pending')).toBe('1');
            consoleError.mockRestore();
        });

        it('takes the guest id with it, from the vault and from a copy an unavailable run left in the tab', async () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const { store, vault } = vaultWith(true);
            vault['chatic-delegator-id'] = 'guest-1';
            await store.hydrate();
            sessionStores.configure({ secret: store, plain: new MemoryStore() });
            sessionStorage.setItem('chatic-delegator-id', 'left-by-an-unavailable-run');

            await relaySession.clearAndRedirect();

            expect(vault).toEqual({});
            expect(sessionStorage.getItem('chatic-delegator-id')).toBeNull();
            consoleError.mockRestore();
        });
    });

    it('persists deviceId through identityStore and writes no raw localStorage copy', () => {
        relaySession.persistDeviceId('device-42');

        expect(mockIdentitySetDeviceId).toHaveBeenCalledWith('device-42');
        expect(localStorage.getItem('chatic-device-id')).toBeNull();
    });
});
