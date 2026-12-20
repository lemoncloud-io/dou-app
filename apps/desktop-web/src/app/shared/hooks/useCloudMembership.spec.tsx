import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const toast = vi.hoisted(() => vi.fn());
vi.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast }));

const cacheDelete = vi.hoisted(() => vi.fn());
const logoutCloudSession = vi.hoisted(() => vi.fn());
const removeJoinedCloud = vi.hoisted(() => vi.fn());
const clearChannel = vi.hoisted(() => vi.fn());
const leaveCloud = vi.hoisted(() => vi.fn());
const rejoinCloudMember = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ selectedCloudId: 'cloud-a' as string | null }));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: { useRuntimeRepositories: () => ({ cloud: { cacheDelete, leaveCloud, rejoinCloudMember } }) },
        session: {
            useLogoutCloudSession: () => ({ logoutCloudSession }),
            getGlobalSessionContext: () => ({ cloud: { cloudId: session.selectedCloudId } }),
        },
    })
);
vi.mock('../stores', () => ({
    useJoinedCloudsStore: (selector: (state: { removeJoinedCloud: () => void }) => unknown) =>
        selector({ removeJoinedCloud }),
    useSelectedChannelStore: { getState: () => ({ clearChannel }) },
}));

import { useServerJoinedCloudsStore } from '../stores/useServerJoinedCloudsStore';
import {
    endedMembershipOf,
    membershipCauseKey,
    resetEndedCloudMemberships,
    useCloudMembership,
    useEndCloudMembership,
} from './useCloudMembership';

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
    vi.clearAllMocks();
    resetEndedCloudMemberships();
    session.selectedCloudId = 'cloud-a';
    cacheDelete.mockResolvedValue(undefined);
    logoutCloudSession.mockResolvedValue(undefined);
    useServerJoinedCloudsStore.getState().setList('acct', [{ id: 'cloud-a' }, { id: 'cloud-b' }]);
});

describe('reading why a cloud refused', () => {
    it('tells leaving from removal by the wire text', () => {
        expect(endedMembershipOf(new Error('403 FORBIDDEN - member banned @doPostDelegateCloud'))).toBe('banned');
        expect(endedMembershipOf(new Error('403 FORBIDDEN - member leaved @refreshToken'))).toBe('leaved');
    });

    it('does not read an invite refusal or another 403 as the membership ending', () => {
        expect(endedMembershipOf(new Error('403 FORBIDDEN - member banned (owner only) @accept'))).toBeNull();
        expect(endedMembershipOf(new Error('403 FORBIDDEN - not owner of cloud'))).toBeNull();
        expect(endedMembershipOf(new Error('Network Error'))).toBeNull();
    });

    it('names the cause of a refused leave, removal or lift', () => {
        expect(membershipCauseKey(new Error('503 UNAVAILABLE - leave not finished (relay)'))).toBe(
            'cloud.membership.cause.unfinished'
        );
        expect(membershipCauseKey(new Error('503 UNAVAILABLE - relay not confirmed'))).toBe(
            'cloud.membership.cause.notConfirmed'
        );
        expect(membershipCauseKey(new Error('403 FORBIDDEN - owner can not leave'))).toBe(
            'cloud.membership.cause.owner'
        );
        expect(membershipCauseKey(new Error('403 FORBIDDEN - not owner of cloud'))).toBe(
            'cloud.membership.cause.notOwner'
        );
        expect(membershipCauseKey(new Error('400 INVALID - member leaved'))).toBe(
            'cloud.membership.cause.leftByThemselves'
        );
        expect(membershipCauseKey(new Error('Network Error'))).toBe('cloud.membership.cause.network');
        expect(membershipCauseKey(new Error('500 INTERNAL'))).toBe('cloud.membership.cause.other');
    });
});

describe('useEndCloudMembership', () => {
    it('drops the cloud from every list on this device and leaves it when it is the one open', async () => {
        const { result } = renderHook(() => useEndCloudMembership(), { wrapper });

        await act(() => result.current('cloud-a', 'banned'));

        expect(removeJoinedCloud).toHaveBeenCalledWith('cloud-a');
        expect(useServerJoinedCloudsStore.getState().list).toEqual([{ id: 'cloud-b' }]);
        expect(cacheDelete).toHaveBeenCalledWith('cloud-a');
        expect(logoutCloudSession).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledWith({ description: expect.any(String) });
    });

    it('stays where it is when the ended cloud is not the open one', async () => {
        session.selectedCloudId = 'cloud-b';
        const { result } = renderHook(() => useEndCloudMembership(), { wrapper });

        await act(() => result.current('cloud-a', 'leaved'));

        expect(removeJoinedCloud).toHaveBeenCalledWith('cloud-a');
        expect(logoutCloudSession).not.toHaveBeenCalled();
    });

    it('runs once when the leave answer and the cloud.left push both arrive', async () => {
        const { result } = renderHook(() => useEndCloudMembership(), { wrapper });

        await act(() => Promise.all([result.current('cloud-a', 'leaved'), result.current('cloud-a', 'leaved')]));
        await act(() => result.current('cloud-a', 'leaved'));

        expect(logoutCloudSession).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledTimes(1);
    });

    it('leaves the open room and the session, then says so', async () => {
        const { result } = renderHook(() => useEndCloudMembership(), { wrapper });

        await act(() => result.current('cloud-a', 'leaved'));

        expect(clearChannel).toHaveBeenCalledTimes(1);
        expect(logoutCloudSession).toHaveBeenCalledTimes(1);
    });

    it('says nothing when leaving the session fails, and tries again on the next call', async () => {
        logoutCloudSession.mockRejectedValueOnce(new Error('logout failed'));
        const { result } = renderHook(() => useEndCloudMembership(), { wrapper });

        await act(() => result.current('cloud-a', 'banned'));
        expect(toast).not.toHaveBeenCalled();

        await act(() => result.current('cloud-a', 'banned'));
        expect(logoutCloudSession).toHaveBeenCalledTimes(2);
        expect(toast).toHaveBeenCalledTimes(1);
    });
});

describe('useCloudMembership', () => {
    it('sends nothing when the cloud it was asked about is no longer the open one', async () => {
        const { result } = renderHook(() => useCloudMembership(), { wrapper });

        await expect(result.current.leave('cloud-b')).rejects.toThrow('not the open cloud');
        await expect(result.current.remove('cloud-b', 'u-2')).rejects.toThrow('not the open cloud');
        await expect(result.current.lift('cloud-b', 'u-2')).rejects.toThrow('not the open cloud');
        expect(leaveCloud).not.toHaveBeenCalled();
        expect(rejoinCloudMember).not.toHaveBeenCalled();
        expect(membershipCauseKey(new Error('cloud[cloud-b] is not the open cloud'))).toBe(
            'cloud.membership.cause.otherCloud'
        );
    });

    it('sends to the open cloud: leave with no user, remove and lift with one', async () => {
        leaveCloud.mockResolvedValue({});
        rejoinCloudMember.mockResolvedValue({});
        const { result } = renderHook(() => useCloudMembership(), { wrapper });

        await act(() => result.current.leave('cloud-a'));
        await act(() => result.current.remove('cloud-a', 'u-2'));
        await act(() => result.current.lift('cloud-a', 'u-2'));

        expect(leaveCloud).toHaveBeenNthCalledWith(1);
        expect(leaveCloud).toHaveBeenNthCalledWith(2, 'u-2');
        expect(rejoinCloudMember).toHaveBeenCalledWith('u-2');
    });
});
