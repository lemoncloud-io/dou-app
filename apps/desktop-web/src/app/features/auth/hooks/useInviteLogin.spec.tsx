import type { ReactNode } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    loginGuest,
    registerUserWithInviteCode,
    getIdentityContext,
    getActiveSessionUser,
    fetchInviteCodeInfo,
    cacheWrite,
    forgetInviteLogin,
} = vi.hoisted(() => ({
    loginGuest: vi.fn(),
    registerUserWithInviteCode: vi.fn(),
    getIdentityContext: vi.fn(),
    getActiveSessionUser: vi.fn(),
    fetchInviteCodeInfo: vi.fn(),
    cacheWrite: vi.fn(),
    forgetInviteLogin: vi.fn(),
}));

vi.mock('../apis', () => ({ fetchInviteCodeInfo }));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useDynamicDeviceId: () => ({ deviceId: 'device-1' }),
            useLoginRelayGuestByDevice: () => ({ mutateAsync: loginGuest }),
            useSwitchCloudSession: () => ({ switchCloud: vi.fn() }),
            useSiteSwitch: () => ({ switchSite: vi.fn() }),
            getIdentityContext,
            getActiveSessionUser,
            registerUserWithInviteCode,
            forgetInviteLogin,
        },
        data: {
            useRuntimeRepositories: () => ({ cloud: { cacheWrite, cacheRead: vi.fn().mockResolvedValue(null) } }),
            cloudsKeys: { all: ['clouds'] },
            getAcceptorId: () => 'account-1',
            withAcceptor: (_: unknown, id: string) => [id],
        },
        settings: {
            get: (key: string) =>
                ({
                    'net.relay.backend': 'https://api.eureka.codes/dou-d1',
                    'net.admin.backend': 'https://api.eureka.codes/d1',
                })[key],
        },
    })
);

import { useJoinedCloudsStore } from '../../../shared/stores';

import { useInviteLogin } from './useInviteLogin';

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('useInviteLogin with a link naming an untrusted backend', () => {
    beforeEach(() => getIdentityContext.mockReturnValue({ delegatorId: null, isAuthenticated: false }));
    afterEach(() => vi.clearAllMocks());

    it('refuses before any guest session is created or the code is sent', async () => {
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        let failure: unknown;
        await act(async () => {
            failure = await result.current.login(
                'https://app.chatic.io/s?code=invt:1:abc&backend=https://evil.example/x'
            );
        });

        expect(failure).toEqual({ kind: 'backend' });
        expect(result.current.error).toEqual({ kind: 'backend' });
        expect(loginGuest).not.toHaveBeenCalled();
        expect(registerUserWithInviteCode).not.toHaveBeenCalled();
    });

    it('goes on to the guest login for a configured backend', async () => {
        loginGuest.mockRejectedValue(new Error('offline'));
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        await act(async () => {
            await result.current.login('https://app.chatic.io/s?code=invt:1:abc&backend=https://api.eureka.codes/d1');
        });

        expect(loginGuest).toHaveBeenCalledWith('device-1');
        expect(result.current.error).toMatchObject({ kind: 'server' });
    });
});

const encodedLink = (payload: unknown): string =>
    `https://app-dev.chatic.io/i?t=${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;

describe('useInviteLogin with an encoded link', () => {
    beforeEach(() => getIdentityContext.mockReturnValue({ delegatorId: 'delegator-1', isAuthenticated: true }));
    afterEach(() => vi.clearAllMocks());

    it('exchanges the code against the backend the link names', async () => {
        fetchInviteCodeInfo.mockResolvedValue(null);
        registerUserWithInviteCode.mockResolvedValue({ handle: 'invite-login-1', cloudId: null });
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        let failure: unknown;
        await act(async () => {
            failure = await result.current.login(encodedLink({ c: 'invt:1:abc', a: 'uzjpiaey7a', s: 'dev' }));
        });

        expect(failure).toBeNull();
        expect(registerUserWithInviteCode).toHaveBeenCalledWith(
            'invt:1:abc',
            'delegator-1',
            'https://uzjpiaey7a.execute-api.ap-northeast-2.amazonaws.com/dev'
        );
    });

    it('carries the phone check token when the verified path enters', async () => {
        registerUserWithInviteCode.mockResolvedValue({ handle: 'invite-login-1', cloudId: null });
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        await act(async () => {
            await result.current.enterVerified(
                { code: 'invt:1:abc', backend: 'https://b.example', info: null, createdGuest: false },
                'accept-token'
            );
        });

        expect(registerUserWithInviteCode).toHaveBeenCalledWith(
            'invt:1:abc',
            'delegator-1',
            'https://b.example',
            'accept-token'
        );
    });

    it('records the account that joined on the cached cloud and the joined-clouds entry', async () => {
        fetchInviteCodeInfo.mockResolvedValue(null);
        registerUserWithInviteCode.mockResolvedValue({ handle: 'invite-login-1', cloudId: '1000009' });
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        await act(async () => {
            await result.current.login(encodedLink({ c: 'invt:1:abc', a: 'uzjpiaey7a', s: 'dev' }));
        });

        expect(cacheWrite).toHaveBeenCalledWith(
            expect.objectContaining({ id: '1000009', cloudType: 'invited', acceptedBy: ['account-1'] })
        );
        expect(useJoinedCloudsStore.getState().joinedClouds['1000009']).toMatchObject({ ownerUid: 'account-1' });
    });

    it('lets the runtime forget the invite answer — the cloud is entered the ordinary way, not with it', async () => {
        fetchInviteCodeInfo.mockResolvedValue(null);
        registerUserWithInviteCode.mockResolvedValue({ handle: 'invite-login-1', cloudId: '1000009' });
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        await act(async () => {
            await result.current.login(encodedLink({ c: 'invt:1:abc', a: 'uzjpiaey7a', s: 'dev' }));
        });

        expect(forgetInviteLogin).toHaveBeenCalledWith('invite-login-1');
    });

    it('refuses a relay invite before any guest session is created or the code is sent', async () => {
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        let failure: unknown;
        await act(async () => {
            failure = await result.current.login(encodedLink({ c: 'invt:1:abc', r: 1 }));
        });

        expect(failure).toEqual({ kind: 'relay' });
        expect(result.current.error).toEqual({ kind: 'relay' });
        expect(loginGuest).not.toHaveBeenCalled();
        expect(registerUserWithInviteCode).not.toHaveBeenCalled();
    });

    it('drops the failure when the caller clears it', async () => {
        const { result } = renderHook(() => useInviteLogin(), { wrapper });
        await act(async () => {
            await result.current.login(encodedLink({ c: 'invt:1:abc', r: 1 }));
        });
        expect(result.current.error).toEqual({ kind: 'relay' });

        act(() => result.current.clearError());

        expect(result.current.error).toBeNull();
    });

    it('refuses a link with no address rather than falling back to the relay server', async () => {
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        let failure: unknown;
        await act(async () => {
            failure = await result.current.login(encodedLink({ c: 'invt:1:abc' }));
        });

        expect(failure).toEqual({ kind: 'unmarked' });
        expect(registerUserWithInviteCode).not.toHaveBeenCalled();
    });
});

describe('useInviteLogin while a session is already signed in', () => {
    beforeEach(() => getIdentityContext.mockReturnValue({ delegatorId: null, isAuthenticated: true }));
    afterEach(() => vi.clearAllMocks());

    it('answers an account with a typed error the dialog can translate, and sends nothing', async () => {
        getActiveSessionUser.mockReturnValue({ userRole: 'main' });
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        let failure: unknown;
        await act(async () => {
            failure = await result.current.login('invt:1:abc');
        });

        expect(failure).toEqual({ kind: 'loggedIn' });
        expect(result.current.error).toEqual({ kind: 'loggedIn' });
        expect(result.current.isSubmitting).toBe(false);
        expect(loginGuest).not.toHaveBeenCalled();
        expect(registerUserWithInviteCode).not.toHaveBeenCalled();
    });

    it('lets a guest session that has no delegatorId yet go on to the guest login', async () => {
        getActiveSessionUser.mockReturnValue({ userRole: 'guest' });
        loginGuest.mockRejectedValue(new Error('offline'));
        const { result } = renderHook(() => useInviteLogin(), { wrapper });

        await act(async () => {
            await result.current.login('invt:1:abc');
        });

        expect(loginGuest).toHaveBeenCalledWith('device-1');
        expect(result.current.error).toMatchObject({ kind: 'server' });
    });
});
