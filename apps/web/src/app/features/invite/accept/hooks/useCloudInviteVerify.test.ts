import { act, renderHook } from '@testing-library/react';

let mockAccountId: string | null = null;
let mockJoined: { id: string; isOwner?: boolean }[] | undefined;
let mockJoinedFailed = false;
let mockPaired = false;
const mockHoldSheet = jest.fn();
const mockStart = jest.fn().mockResolvedValue(undefined);
const mockToast = jest.fn();
const mockT = (key: string) => key;

jest.mock('@chatic/logger', () => ({ logger: { info: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('@chatic/runtime-react', () => ({
    runtime: { session: { needsInvitePhoneVerify: () => true, useIsPairedSession: () => mockPaired } },
}));
jest.mock('../../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => true,
    useInviteAcceptPhoneVerifyEnabled: () => true,
    useJoinedCloudList: () => ({ data: mockJoined, isError: mockJoinedFailed }),
    useSignedInAccountId: () => mockAccountId,
}));
jest.mock('./useInviteAcceptVerify', () => ({
    useInviteAcceptVerify: () => ({ start: mockStart, state: { step: 'confirm', otpMisses: 0 } }),
}));
jest.mock('./useEnterInvitedCloud', () => ({ useEnterInvitedCloud: () => ({ enterCloud: jest.fn() }) }));
jest.mock('../../stores/useGuestCloudStore', () => ({
    useGuestCloudStore: (pick: (s: Record<string, unknown>) => unknown) =>
        pick({ rememberJoin: jest.fn(), rememberLinkable: jest.fn(), holdSheet: mockHoldSheet }),
}));

import { useCloudInviteVerify } from './useCloudInviteVerify';
import type { InviteInfo } from '../types';

const INFO = { cloudId: 'c1', last4: '0002', channelId: 'ch1' } as InviteInfo;
const USED = { ...INFO, checkedAt: 1 } as InviteInfo;

const setup = (enterJoined = jest.fn(), info = INFO) => {
    const invite = { accept: jest.fn(), enterJoined } as never;
    return renderHook(() => useCloudInviteVerify(info, invite));
};

const signIn = (result: { current: ReturnType<typeof useCloudInviteVerify> }) => act(() => result.current.onSignedIn());

describe('useCloudInviteVerify — sign in first (S7)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAccountId = null;
        mockJoined = undefined;
        mockJoinedFailed = false;
        mockPaired = false;
    });

    it('offers sign-in first while signed out', () => {
        const { result } = setup();

        expect(result.current.signInFirst).toBe(true);
    });

    it('resumes the accept through the number check once the sign-in lands', () => {
        const { result, rerender } = setup();
        signIn(result);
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
        const { result, rerender } = setup(enterJoined, USED);
        act(() => result.current.onSignedIn());

        mockAccountId = 'acc-1';
        mockJoined = [{ id: 'c1' }];
        rerender();

        expect(enterJoined).toHaveBeenCalledTimes(1);
        expect(mockStart).not.toHaveBeenCalled();
        expect(mockToast).toHaveBeenCalledWith({ title: 'inviteAcceptVerify.alreadyIn' });
    });

    it('resumes the accept of an unused room invite though the account already joined the cloud', () => {
        const enterJoined = jest.fn();
        const { result, rerender } = setup(enterJoined);
        signIn(result);

        mockAccountId = 'acc-1';
        mockJoined = [{ id: 'c1', isOwner: false }];
        rerender();

        expect(mockStart).toHaveBeenCalledTimes(1);
        expect(enterJoined).not.toHaveBeenCalled();
    });

    it('does not offer sign-in first to a signed-in person', () => {
        mockAccountId = 'acc-1';
        const { result } = setup();

        expect(result.current.signInFirst).toBe(false);
    });

    it('shows the accept as busy while it waits for the account, and holds the save sheet', () => {
        const { result, unmount } = setup();
        expect(mockHoldSheet).toHaveBeenLastCalledWith(true);
        signIn(result);

        expect(result.current.resuming).toBe(true);
        unmount();
        expect(mockHoldSheet).toHaveBeenLastCalledWith(false);
    });

    it('goes on with the accept when the joined list cannot be read', () => {
        const { result, rerender } = setup();
        signIn(result);

        mockAccountId = 'acc-1';
        mockJoinedFailed = true;
        rerender();

        expect(mockStart).toHaveBeenCalledTimes(1);
        expect(result.current.resuming).toBe(false);
    });

    it('does not accept twice when the person taps Accept before the list lands', () => {
        const { result, rerender } = setup();
        signIn(result);
        mockAccountId = 'acc-1';
        rerender();

        act(() => result.current.accept());
        mockJoined = [];
        rerender();

        expect(mockStart).toHaveBeenCalledTimes(1);
    });
});

describe('useCloudInviteVerify — an account already in the cloud', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAccountId = 'acc-1';
        mockJoined = [{ id: 'c1', isOwner: false }];
        mockJoinedFailed = false;
        mockPaired = false;
    });

    const press = (info: InviteInfo) => {
        const enterJoined = jest.fn();
        const { result } = setup(enterJoined, info);
        act(() => result.current.accept());
        return { accepted: mockStart.mock.calls.length, entered: enterJoined.mock.calls.length };
    };

    it('accepts an unused room invite, since only the accept puts the person into the room', () => {
        expect(press(INFO)).toEqual({ accepted: 1, entered: 0 });
        expect(mockToast).not.toHaveBeenCalled();
    });

    it('enters directly with an invite that was used, or one that names no room', () => {
        expect(press(USED)).toEqual({ accepted: 0, entered: 1 });
        expect(press({ ...INFO, channelId: undefined })).toEqual({ accepted: 0, entered: 1 });
    });

    it('enters directly for the owner, whom the server refuses as an invitee', () => {
        mockJoined = [{ id: 'c1', isOwner: true }];

        expect(press(INFO)).toEqual({ accepted: 0, entered: 1 });
    });
});

describe('useCloudInviteVerify — paired session', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAccountId = null;
        mockJoined = undefined;
        mockJoinedFailed = false;
        mockPaired = true;
    });

    it('offers no sign-in, asks to log out and never starts the accept', () => {
        const { result } = setup();

        expect(result.current.signInFirst).toBe(false);
        expect(result.current.pairedBlocked).toBe(true);
        act(() => result.current.accept());
        expect(mockStart).not.toHaveBeenCalled();
    });

    it('blocks an account-wide pairing the same way', () => {
        mockAccountId = 'approver';
        mockJoined = [];
        const { result } = setup();

        expect(result.current.pairedBlocked).toBe(true);
    });

    it('asks to log out for a new room in a cloud the paired account already joined', () => {
        mockAccountId = 'approver';
        mockJoined = [{ id: 'c1' }];
        const enterJoined = jest.fn();
        const { result } = setup(enterJoined);

        expect(result.current.pairedBlocked).toBe(true);
        act(() => result.current.accept());
        expect(enterJoined).not.toHaveBeenCalled();
    });

    it('enters a cloud the paired account already joined with an invite that was used', () => {
        mockAccountId = 'approver';
        mockJoined = [{ id: 'c1' }];
        const enterJoined = jest.fn();
        const { result } = setup(enterJoined, USED);

        expect(result.current.pairedBlocked).toBe(false);
        act(() => result.current.accept());
        expect(enterJoined).toHaveBeenCalledTimes(1);
    });
});
