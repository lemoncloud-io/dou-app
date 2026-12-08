import { act, renderHook } from '@testing-library/react';

let mockRelayUser: { id?: string; userRole?: string } | null = { id: 'A', userRole: 'user' };

jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        session: {
            useRelaySessionUser: () => null,
            getRelaySessionUser: () => mockRelayUser,
        },
    },
}));

import { useSignedInAccountId } from './useCloudAccess';

describe('useSignedInAccountId', () => {
    it('E15: a tab that did not sign out reads the account again when it next gets focus', () => {
        const { result } = renderHook(() => useSignedInAccountId());
        expect(result.current).toBe('A');

        mockRelayUser = null;
        expect(result.current).toBe('A');

        act(() => {
            window.dispatchEvent(new Event('focus'));
        });
        expect(result.current).toBeNull();
    });
});
