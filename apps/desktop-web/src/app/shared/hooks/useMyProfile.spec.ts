import { beforeEach, describe, expect, it, vi } from 'vitest';

import { act, renderHook, waitFor } from '@testing-library/react';

const mockSetMyProfile = vi.fn();
const mockGetMyProfile = vi.fn();
const mockObserveItem = vi.fn();
const mockRepositories = {
    profile: { setMyProfile: mockSetMyProfile, getMyProfile: mockGetMyProfile, observeItem: mockObserveItem },
};
let mockSelectedSiteId: string | null = 'place-a';
let mockVerified = true;

vi.mock('@chatic/logger', () => ({
    logger: { error: vi.fn() },
}));
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => mockRepositories,
        },
        session: {
            useSessionSelection: () => ({ selectedSiteId: mockSelectedSiteId }),
            useSessionIdentity: () => ({ userId: 'me' }),
        },
        connection: {
            useRuntimeSocketState: () => ({ isVerified: mockVerified }),
        },
    })
);

import { useMyProfile, useSaveMyProfile } from './useMyProfile';

beforeEach(() => {
    vi.clearAllMocks();
    mockSelectedSiteId = 'place-a';
    mockVerified = true;
    mockObserveItem.mockReturnValue(() => undefined);
    mockGetMyProfile.mockResolvedValue(null);
    mockSetMyProfile.mockResolvedValue({ id: 'place-b@me', nick: 'Raine' });
});

describe('useSaveMyProfile', () => {
    it('names the place selected at the time of the save, not the one the hook mounted on', async () => {
        const { result, rerender } = renderHook(() => useSaveMyProfile());

        mockSelectedSiteId = 'place-b';
        rerender();
        await act(async () => {
            await result.current.save({ nick: 'Raine' } as never);
        });

        expect(mockSetMyProfile).toHaveBeenCalledWith({ nick: 'Raine' }, 'place-b');
    });
});

describe('useMyProfile — read, aligned with web', () => {
    it('reads the profile by itself once the socket verifies, and follows the cached row', async () => {
        const { result } = renderHook(() => useMyProfile());

        expect(mockObserveItem).toHaveBeenCalledWith('place-a@me', expect.any(Function));
        await waitFor(() => expect(mockGetMyProfile).toHaveBeenCalledTimes(1));

        act(() => mockObserveItem.mock.calls[0][1]({ id: 'place-a@me', nick: 'Raine' }));
        expect(result.current.profile).toEqual({ id: 'place-a@me', nick: 'Raine' });
    });
});
