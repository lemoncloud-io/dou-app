import { renderHook } from '@testing-library/react';

import { getActiveSessionUser } from '@chatic/runtime/api';
import { useGlobalSession } from './useGlobalSession';

import { useRuntimeProfile } from './useRuntimeProfile';
import { useRuntimeRepositories } from '../../../../data/hooks/useRuntimeRepositories';

jest.mock('@chatic/runtime/api/session/sessionReads', () => ({ getActiveSessionUser: jest.fn() }));
jest.mock('./useGlobalSession', () => ({ useGlobalSession: jest.fn() }));
jest.mock('../../../../data/hooks/useRuntimeRepositories', () => ({ useRuntimeRepositories: jest.fn() }));

const observeItemMock = jest.fn();

const emit = (user: unknown) => {
    observeItemMock.mockImplementation((_id: string, cb: (u: unknown) => void) => {
        if (user !== undefined) cb(user);
        return jest.fn();
    });
};

const setSession = (opts: { userId: string | null; sessionUser?: unknown; hasCloud?: boolean }) => {
    (useGlobalSession as jest.Mock).mockReturnValue({
        identity: { userId: opts.userId },
        cloud: { isActive: !!opts.hasCloud },
    });
    (getActiveSessionUser as jest.Mock).mockReturnValue(opts.sessionUser ?? null);
};

beforeEach(() => {
    jest.clearAllMocks();
    (useRuntimeRepositories as jest.Mock).mockReturnValue({ user: { observeItem: observeItemMock } });
    emit(undefined);
});

describe('useRuntimeProfile', () => {
    it('seeds synchronously from the session token payload before the cache emits (no flash)', () => {
        setSession({ userId: 'me', sessionUser: { userRole: 'user', name: 'Seed' }, hasCloud: false });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.userRole).toBe('user');
        expect(result.current.isGuest).toBe(false);
        expect(result.current.isCloudActive).toBe(false);
        expect(result.current.userName).toBe('Seed');
    });

    it('tracks the cached profile once it emits, overriding the session seed', () => {
        setSession({ userId: 'me', sessionUser: { userRole: 'guest', name: 'Seed' }, hasCloud: false });
        emit({ userRole: 'user', name: 'Cache', photo: 'p.png' });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.userRole).toBe('user');
        expect(result.current.userName).toBe('Cache');
        expect(result.current.photo).toBe('p.png');
        expect(result.current.isGuest).toBe(false);
    });

    it('stops reporting guest once the session switches identity, even if only the OLD uid is cached', () => {
        setSession({ userId: 'device-user', sessionUser: { userRole: 'guest', name: 'Guest' } });
        emit({ userRole: 'guest', name: 'Guest cache' });

        const { result, rerender } = renderHook(() => useRuntimeProfile());
        expect(result.current.isGuest).toBe(true);

        setSession({ userId: 'main-user', sessionUser: { userRole: 'user', name: 'Main' } });
        emit(undefined);
        rerender();

        expect(result.current.userRole).toBe('user');
        expect(result.current.isGuest).toBe(false);
    });

    it('keeps guest when the cached row omits userRole (field-level fallback to the token seed)', () => {
        setSession({ userId: 'me', sessionUser: { userRole: 'guest', name: 'Seed' }, hasCloud: false });
        emit({ name: 'CacheNoRole' });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.userRole).toBe('guest');
        expect(result.current.isGuest).toBe(true);
        expect(result.current.userName).toBe('CacheNoRole');
    });

    it('derives isGuest from a guest role', () => {
        setSession({ userId: 'me', sessionUser: { userRole: 'guest' }, hasCloud: false });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.isGuest).toBe(true);
    });

    it('exposes isCloudActive from the active cloud session', () => {
        setSession({ userId: 'me', sessionUser: { userRole: 'user' }, hasCloud: true });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.isCloudActive).toBe(true);
        expect(result.current.isGuest).toBe(false);
    });

    it('shows the account image, not an older thumbnail left on the cached row', () => {
        setSession({ userId: 'me', sessionUser: { uploadId: '9' }, hasCloud: false });
        emit({ cid: 'default', name: 'Cache', thumbnail: 'data:old' });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.avatar).toEqual({ kind: 'upload', cid: 'default', uploadId: '9' });
    });

    it('shows no image after a removal, even with an older thumbnail on the cached row', () => {
        setSession({ userId: 'me', sessionUser: { uploadId: '', photo: '' }, hasCloud: false });
        emit({ cid: 'default', name: 'Cache', thumbnail: 'data:old' });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.avatar).toEqual({ kind: 'none' });
    });

    it('falls back to Unknown with no session and no uid', () => {
        setSession({ userId: null });

        const { result } = renderHook(() => useRuntimeProfile());

        expect(result.current.userName).toBe('Unknown');
        expect(result.current.isGuest).toBe(false);
        expect(observeItemMock).not.toHaveBeenCalled();
    });
});
