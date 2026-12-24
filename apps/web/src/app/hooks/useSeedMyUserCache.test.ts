import { renderHook, waitFor } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { useSeedMyUserCache } from './useSeedMyUserCache';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: jest.fn(),
        },
        session: {
            useSessionIdentity: jest.fn(),
            getActiveSessionUser: jest.fn(),
        },
    })
);

const cacheReadMock = jest.fn();
const cacheWriteMock = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    cacheReadMock.mockResolvedValue(null);
    cacheWriteMock.mockResolvedValue(undefined);
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
        user: { cacheRead: cacheReadMock, cacheWrite: cacheWriteMock },
    });
    (runtime.session.useSessionIdentity as jest.Mock).mockReturnValue({ userId: 'me' });
    (runtime.session.getActiveSessionUser as jest.Mock).mockReturnValue({ name: 'Seed', photo: 'seed.png' });
});

describe('useSeedMyUserCache', () => {
    it('seeds the user cache from the active session token user when the cache is empty', async () => {
        renderHook(() => useSeedMyUserCache());

        await waitFor(() => expect(cacheWriteMock).toHaveBeenCalledTimes(1));
        expect(cacheWriteMock).toHaveBeenCalledWith({ id: 'me', name: 'Seed', photo: 'seed.png' });
    });

    it('leaves the sign-up email of the session user out of the seeded row', async () => {
        const sessionUser = { name: 'Seed', email: 'signup@home.example' };
        (runtime.session.getActiveSessionUser as jest.Mock).mockReturnValue(sessionUser);
        renderHook(() => useSeedMyUserCache());

        await waitFor(() => expect(cacheWriteMock).toHaveBeenCalledWith({ id: 'me', name: 'Seed' }));
        expect(sessionUser.email).toBe('signup@home.example');
    });

    it('does not clobber an existing cached user (seed only when empty)', async () => {
        cacheReadMock.mockResolvedValue({ id: 'me', name: 'FromCache' });

        renderHook(() => useSeedMyUserCache());

        await waitFor(() => expect(cacheReadMock).toHaveBeenCalled());
        expect(cacheWriteMock).not.toHaveBeenCalled();
    });

    it('does nothing when there is no session user', async () => {
        (runtime.session.getActiveSessionUser as jest.Mock).mockReturnValue(null);

        renderHook(() => useSeedMyUserCache());

        await Promise.resolve();
        expect(cacheReadMock).not.toHaveBeenCalled();
        expect(cacheWriteMock).not.toHaveBeenCalled();
    });

    it('does nothing without a userId', async () => {
        (runtime.session.useSessionIdentity as jest.Mock).mockReturnValue({ userId: null });

        renderHook(() => useSeedMyUserCache());

        await Promise.resolve();
        expect(cacheReadMock).not.toHaveBeenCalled();
        expect(cacheWriteMock).not.toHaveBeenCalled();
    });
});
