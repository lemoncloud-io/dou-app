import { act, renderHook } from '@testing-library/react';

type Listener = (user: { id: string; email?: string } | null) => void;

const listeners = new Map<string, Listener>();
const observeItem = jest.fn((id: string, listener: Listener) => {
    listeners.set(id, listener);
    return () => listeners.delete(id);
});
const repositories = { user: { observeItem } };

jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        data: { useRuntimeRepositories: () => repositories },
        session: {
            useSessionIdentity: () => ({ userId: 'me' }),
            useUidInCloud: (cid: string) => (cid === 'c1' ? 'me-in-c1' : null),
        },
    },
}));

jest.mock('../../../hooks', () => ({ useSelectedCloudId: () => 'c1' }));

import { useMemberWorkEmail } from './useMemberWorkEmail';

beforeEach(() => {
    listeners.clear();
    observeItem.mockClear();
});

describe('useMemberWorkEmail', () => {
    it("follows the member's address in the user cache", () => {
        const { result } = renderHook(() => useMemberWorkEmail('u1'));
        expect(result.current).toBe('');

        act(() => listeners.get('u1')?.({ id: 'u1', email: 'lee@company.com' }));
        expect(result.current).toBe('lee@company.com');

        act(() => listeners.get('u1')?.({ id: 'u1', email: '' }));
        expect(result.current).toBe('');
    });

    it.each(['me', 'me-in-c1'])('never reads my own row (%s), which may hold my sign-up email', id => {
        const { result } = renderHook(() => useMemberWorkEmail(id));
        expect(result.current).toBe('');
        expect(observeItem).not.toHaveBeenCalled();
    });

    it("does not show one member's address on the next one", () => {
        const { result, rerender } = renderHook(({ id }) => useMemberWorkEmail(id), { initialProps: { id: 'u1' } });
        act(() => listeners.get('u1')?.({ id: 'u1', email: 'lee@company.com' }));

        rerender({ id: 'u2' });
        expect(result.current).toBe('');
    });
});
