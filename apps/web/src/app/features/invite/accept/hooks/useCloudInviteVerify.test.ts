import { act, renderHook } from '@testing-library/react';

let mockAccountId: string | null = null;
let mockJoined: { id: string }[] | undefined = [];
const mockStart = jest.fn().mockResolvedValue(undefined);

jest.mock('@chatic/logger', () => ({ logger: { info: jest.fn() } }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: { session: { needsInvitePhoneVerify: () => true } },
}));
jest.mock('../../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => true,
    useInviteAcceptPhoneVerifyEnabled: () => true,
    useJoinedCloudList: () => ({ data: mockJoined }),
    useSignedInAccountId: () => mockAccountId,
}));
jest.mock('./useInviteAcceptVerify', () => ({
    useInviteAcceptVerify: () => ({ start: mockStart, state: { step: 'confirm', otpMisses: 0 } }),
}));
jest.mock('./useEnterInvitedCloud', () => ({ useEnterInvitedCloud: () => ({ enterCloud: jest.fn() }) }));
jest.mock('../../stores/useGuestCloudStore', () => ({
    useGuestCloudStore: (pick: (s: Record<string, unknown>) => unknown) =>
        pick({ showCard: jest.fn(), rememberLinkable: jest.fn() }),
}));

import { useCloudInviteVerify } from './useCloudInviteVerify';
import type { InviteInfo } from '../types';

const INFO = { cloudId: 'c1', last4: '0002', channelId: 'ch1' } as InviteInfo;

const setup = (enterJoined = jest.fn()) => {
    const invite = { accept: jest.fn(), enterJoined } as never;
    return renderHook(() => useCloudInviteVerify(INFO, invite));
};

describe('useCloudInviteVerify — sign in first (S7)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAccountId = null;
        mockJoined = [];
    });

    it('offers sign-in first while signed out', () => {
        const { result } = setup();

        expect(result.current.signInFirst).toBe(true);
    });

    it('resumes the accept through the number check once the sign-in lands', () => {
        const { result, rerender } = setup();
        act(() => result.current.onSignedIn());
        expect(mockStart).not.toHaveBeenCalled();
        expect(result.current.signInFirst).toBe(false);

        mockAccountId = 'acc-1';
        mockJoined = undefined;
        rerender();
        expect(mockStart).not.toHaveBeenCalled();

        mockJoined = [];
        rerender();
        expect(mockStart).toHaveBeenCalledTimes(1);
        expect(result.current.active).toBe(true);

        rerender();
        expect(mockStart).toHaveBeenCalledTimes(1);
    });

    it('enters directly when the signed-in account already joined the cloud', () => {
        const enterJoined = jest.fn();
        const { result, rerender } = setup(enterJoined);
        act(() => result.current.onSignedIn());

        mockAccountId = 'acc-1';
        mockJoined = [{ id: 'c1' }];
        rerender();

        expect(enterJoined).toHaveBeenCalledTimes(1);
        expect(mockStart).not.toHaveBeenCalled();
    });

    it('does not offer sign-in first to a signed-in person', () => {
        mockAccountId = 'acc-1';
        const { result } = setup();

        expect(result.current.signInFirst).toBe(false);
    });
});
