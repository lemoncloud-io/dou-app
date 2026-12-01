import { act, renderHook, waitFor } from '@testing-library/react';

import { createMyProfileHook } from './useMyProfile';
import type { RuntimeGroups } from './runtimeGroups';

jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));

const observeItem = jest.fn();
const getMyProfile = jest.fn();
const unsubscribe = jest.fn();
let selection: { selectedSiteId: string | null } = { selectedSiteId: 's1' };
let identity: { userId: string | null } = { userId: 'u1' };
let socket = { isVerified: true };

const useMyProfile = createMyProfileHook(
    () =>
        ({
            data: { useRuntimeRepositories: () => ({ profile: { observeItem, getMyProfile } }) },
            session: { useSessionSelection: () => selection, useSessionIdentity: () => identity },
            connection: { useRuntimeSocketState: () => socket },
        }) as unknown as RuntimeGroups
);

beforeEach(() => {
    jest.clearAllMocks();
    observeItem.mockReturnValue(unsubscribe);
    getMyProfile.mockResolvedValue(null);
    selection = { selectedSiteId: 's1' };
    identity = { userId: 'u1' };
    socket = { isVerified: true };
});

describe('useMyProfile — read by itself', () => {
    it('neither observes nor reads without a place and a user', () => {
        selection = { selectedSiteId: null };

        const { result } = renderHook(() => useMyProfile());

        expect(result.current.profile).toBeNull();
        expect(observeItem).not.toHaveBeenCalled();
        expect(getMyProfile).not.toHaveBeenCalled();
    });

    it('observes `${place}@${user}`, reads once, and returns what the cache pushes', async () => {
        const { result } = renderHook(() => useMyProfile());

        expect(observeItem).toHaveBeenCalledWith('s1@u1', expect.any(Function));
        await waitFor(() => expect(getMyProfile).toHaveBeenCalledTimes(1));

        act(() => observeItem.mock.calls[0][1]({ id: 's1@u1', nick: 'Raine' }));
        expect(result.current.profile).toEqual({ id: 's1@u1', nick: 'Raine' });
    });

    it('holds the read until the socket verifies', async () => {
        socket = { isVerified: false };
        const { rerender } = renderHook(() => useMyProfile());
        expect(getMyProfile).not.toHaveBeenCalled();

        socket = { isVerified: true };
        rerender();

        await waitFor(() => expect(getMyProfile).toHaveBeenCalledTimes(1));
    });

    it('sends one read for every consumer mounted together', async () => {
        let finish: (value: null) => void = () => undefined;
        getMyProfile.mockReturnValue(new Promise(resolve => (finish = resolve)));

        renderHook(() => {
            useMyProfile();
            return useMyProfile();
        });

        expect(getMyProfile).toHaveBeenCalledTimes(1);
        await act(async () => finish(null));
    });

    it('stops observing on unmount', () => {
        const { unmount } = renderHook(() => useMyProfile());
        unmount();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});

describe('useMyProfile — load on demand', () => {
    it('reads again when asked and answers with the profile', async () => {
        const { result } = renderHook(() => useMyProfile());
        getMyProfile.mockResolvedValueOnce({ id: 's1@u1', nick: 'Loaded' });

        let loaded: unknown;
        await act(async () => {
            loaded = await result.current.load();
        });

        expect(loaded).toEqual({ id: 's1@u1', nick: 'Loaded' });
        expect(result.current.profile).toEqual({ id: 's1@u1', nick: 'Loaded' });
        expect(result.current.isLoading).toBe(false);
    });

    it('answers null when the read fails, so the caller falls back to the account', async () => {
        socket = { isVerified: false };
        const { result } = renderHook(() => useMyProfile());
        getMyProfile.mockRejectedValueOnce(new Error('offline'));

        let loaded: unknown = 'unset';
        await act(async () => {
            loaded = await result.current.load();
        });

        expect(loaded).toBeNull();
        expect(result.current.profile).toBeNull();
    });
});
