import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const navigate = jest.fn();
const toast = jest.fn();
const createInvite = jest.fn();
const retire = jest.fn();
const record = jest.fn();
const findByPhone = jest.fn();
const sendInviteMessage = jest.fn();
let mockInvites: Array<{ id: string; state?: string }> = [];
let mockIsGuest = false;
let mockLinkedPhone: 'linked' | 'absent' | 'unknown' = 'linked';
let mockProfileAbsent: boolean | undefined = false;
const markPresent = jest.fn(() => {
    mockProfileAbsent = false;
});
let mockRouteState: unknown = null;
let mockQuickInviteEnabled = false;
const quickIssue = jest.fn();
const copyToClipboard = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'ko' } }),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useRuntimeProfile: () => ({ isGuest: mockIsGuest }),
        },
    })
);
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('react-router-dom', () => ({ useLocation: () => ({ state: mockRouteState }) }));
jest.mock('../../../ui/components', () => ({ PageHeader: (p: any) => <div>{p.title}</div> }));

jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../../../hooks', () => ({
    useMyProfile: () => ({ profile: { nick: '보낸이' } }),
    useRelayInviteMutations: () => ({ createInvite }),
    useRelayInvites: () => ({ invites: mockInvites, isLoading: false, refetch: jest.fn() }),
    useSentInviteLog: () => ({ record, findByPhone }),
    useActivePlaceName: () => '두유 홈',
    useLinkedAccounts: () => ({ phone: mockLinkedPhone, social: 'unknown' }),
    usePlaceProfileAbsent: () => ({ absent: mockProfileAbsent, markPresent }),
    useSetMyPlaceProfile: () => jest.fn(),
}));
jest.mock('../../../ui/components/PlaceProfileCreateDialog', () => ({
    PlaceProfileCreateDialog: ({ placeName, onDone, onExit, exit }: any) => (
        <div>
            <span>profile-dialog:{placeName}</span>
            <span>guard:{exit ? 'on' : 'off'}</span>
            <button onClick={onDone}>save-profile</button>
            <button onClick={onExit}>exit-profile</button>
        </div>
    ),
}));
jest.mock('../hooks/useRetireInvite', () => ({ useRetireInvite: () => ({ retire }) }));
jest.mock('../../channels/utils/copyMessageToClipboard', () => ({
    copyMessageToClipboard: (...args: unknown[]) => copyToClipboard(...args),
}));
jest.mock('../hooks/useQuickInvite', () => ({
    useQuickInvite: () => ({ issueRelay: quickIssue, issueCloud: jest.fn() }),
    useQuickInviteEnabled: () => ({ canToggle: true, isEnabled: mockQuickInviteEnabled, setEnabled: jest.fn() }),
}));
jest.mock('../utils/sendInviteMessage', () => ({
    sendInviteMessage: (...args: unknown[]) => sendInviteMessage(...args),
}));
jest.mock('../../auth/components/PhoneVerifySheet', () => ({
    PhoneVerifySheet: ({ mode, onVerified, onClose }: any) => (
        <div>
            <span>verify-sheet:{mode}</span>
            <button onClick={onVerified}>sheet-verified</button>
            <button onClick={onClose}>sheet-close</button>
        </div>
    ),
}));
jest.mock('../components/ReinviteDialog', () => ({
    ReinviteDialog: ({ variant, onViewWaiting, onReissue }: any) => (
        <div>
            <span>reinvite-dialog:{variant}</span>
            <button onClick={onViewWaiting}>go-to-waiting</button>
            <button onClick={onReissue}>reissue</button>
        </div>
    ),
}));

import { ContactInvitePage } from './ContactInvitePage';
import { seedPhoneCountry } from '../../../../testing/phoneCountry';

const seedCountry = (code = 'KR') => {
    seedPhoneCountry(code);
};

const fillPhone = (phone: string) => {
    fireEvent.change(screen.getByPlaceholderText('contactInvite.phonePlaceholder'), { target: { value: phone } });
};

describe('ContactInvitePage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockInvites = [];
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockProfileAbsent = false;
        mockRouteState = null;
        mockQuickInviteEnabled = false;
        findByPhone.mockReturnValue(undefined);
        sendInviteMessage.mockResolvedValue('sms');
        retire.mockResolvedValue('canceled');
        seedCountry();
    });

    it('게스트는 폼 대신 인증 유도 화면을 본다 — 채우고 나서 403으로 막히지 않는다', () => {
        mockIsGuest = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('contactInvite.verifyPrompt.cta')).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('contactInvite.phonePlaceholder')).not.toBeInTheDocument();
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
    });

    it('유도 화면의 CTA가 인증 시트를 login 모드로 연다 (게스트는 세션을 새로 연다)', () => {
        mockIsGuest = true;
        render(<ContactInvitePage />);

        fireEvent.click(screen.getByText('contactInvite.verifyPrompt.cta'));

        expect(screen.getByText('verify-sheet:login')).toBeInTheDocument();
    });

    it('인증을 마치면 유도 화면이 폼으로 바뀐다 (isGuest가 풀리는 경로)', () => {
        mockIsGuest = true;
        const { rerender } = render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.verifyPrompt.cta'));

        mockIsGuest = false;
        fireEvent.click(screen.getByText('sheet-verified'));
        rerender(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.cta')).not.toBeInTheDocument();
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
    });

    it('게스트가 아니면 유도 화면 없이 곧장 폼이다', () => {
        render(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.cta')).not.toBeInTheDocument();
    });

    it('유효하지 않은 전화번호면 인라인 에러를 보여주고 발급하지 않는다', () => {
        render(<ContactInvitePage />);
        fillPhone('02012345678');

        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('contactInvite.phoneInvalidFormat')).toBeInTheDocument();
        expect(createInvite).not.toHaveBeenCalled();
    });

    it('처음 초대하는 번호는 바로 발급하고 record 후 대기 화면으로 이동한다', async () => {
        createInvite.mockResolvedValue({ id: 'invite-1', deeplink: 'https://dou.chatic.io/s?code=abc' });

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+821012345678',
                name: '***5678',
                countryCode: 'KR',
            })
        );
        expect(record).toHaveBeenCalledWith(
            { id: 'invite-1', deeplink: 'https://dou.chatic.io/s?code=abc' },
            { phone: '+821012345678', name: '***5678' }
        );
        await waitFor(() => expect(sendInviteMessage).toHaveBeenCalledWith('+821012345678', expect.any(String)));
        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/invite/invite-1/waiting', { replace: true }));
        expect(toast).toHaveBeenCalledWith({ title: 'contactInvite.sentToast.sms' });
    });

    it('이미 보낸 번호이고 아직 pending이면 재초대 다이얼로그(pending)를 띄우고 바로 발급하지 않는다', () => {
        findByPhone.mockReturnValue({ inviteId: 'invite-old', name: '홍길동' });
        mockInvites = [{ id: 'invite-old', state: 'pending' }];

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('reinvite-dialog:pending')).toBeInTheDocument();
        expect(createInvite).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('go-to-waiting'));
        expect(navigate).toHaveBeenCalledWith('/invite/invite-old/waiting');
        expect(screen.queryByText('reinvite-dialog:pending')).not.toBeInTheDocument();
        expect(createInvite).not.toHaveBeenCalled();
    });

    it('이미 보낸 번호가 만료됐으면 재초대 다이얼로그(expired)에서 이전 초대를 retire한 뒤 재발급한다', async () => {
        findByPhone.mockReturnValue({ inviteId: 'invite-old', name: '홍길동' });
        mockInvites = [{ id: 'invite-old', state: 'expired' }];
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=def' });

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('reinvite-dialog:expired')).toBeInTheDocument();

        fireEvent.click(screen.getByText('reissue'));

        await waitFor(() => expect(retire).toHaveBeenCalledWith(mockInvites[0]));
        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+821012345678',
                name: '홍길동',
                countryCode: 'KR',
            })
        );
        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/invite/invite-new/waiting', { replace: true }));
        expect(retire.mock.invocationCallOrder[0]).toBeLessThan(createInvite.mock.invocationCallOrder[0]);
    });

    it('이미 보낸 번호가 거절됐으면 재초대 다이얼로그(declined)에서 retire(dismiss) 후 재발급한다 (ADR-0043)', async () => {
        findByPhone.mockReturnValue({ inviteId: 'invite-old', name: '홍길동' });
        mockInvites = [{ id: 'invite-old', state: 'rejected' }];
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=def' });

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('reinvite-dialog:declined')).toBeInTheDocument();
        expect(createInvite).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('reissue'));

        await waitFor(() => expect(retire).toHaveBeenCalledWith(mockInvites[0]));
        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+821012345678',
                name: '홍길동',
                countryCode: 'KR',
            })
        );
    });

    it('이전 초대가 목록 창 밖이면 retire 없이 곧장 재발급한다', async () => {
        findByPhone.mockReturnValue({ inviteId: 'invite-gone', name: '홍길동' });
        mockInvites = [];
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=def' });

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('reinvite-dialog:expired')).toBeInTheDocument();

        fireEvent.click(screen.getByText('reissue'));

        await waitFor(() => expect(createInvite).toHaveBeenCalled());
        expect(retire).not.toHaveBeenCalled();
    });

    it('클라 게이트를 지나쳐 발급이 403이면 같은 시트를 폴백으로 연다 (역할 판정은 서버가 원본)', async () => {
        createInvite.mockRejectedValue(new Error('403 FORBIDDEN - not a main user'));

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() => expect(screen.getByText(/^verify-sheet:/)).toBeInTheDocument());
        expect(navigate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('sheet-verified'));
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
        expect(createInvite).toHaveBeenCalledTimes(1);
        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toHaveValue('01012345678');
    });

    it('인증으로 풀리지 않는 403(탈퇴·정지)은 시트를 다시 열지 않고 안내한다', async () => {
        createInvite.mockRejectedValue(new Error('403 FORBIDDEN - suspended'));

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));
        await waitFor(() => expect(screen.getByText(/^verify-sheet:/)).toBeInTheDocument());
        fireEvent.click(screen.getByText('sheet-verified'));

        fireEvent.click(screen.getByText('contactInvite.submit'));
        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'contactInvite.issueForbidden', variant: 'destructive' })
        );
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
    });

    it('403 폴백은 게이트 모드와 무관하게 항상 login이다 (ADR-0042 §3)', async () => {
        mockLinkedPhone = 'linked';
        createInvite.mockRejectedValue(new Error('403 FORBIDDEN - not a main user'));

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() => expect(screen.getByText('verify-sheet:login')).toBeInTheDocument());
        expect(screen.queryByText('verify-sheet:link')).not.toBeInTheDocument();
    });

    it('403 폴백은 한 번만 제안한다 — 인증하지 않고 닫아도 다시 열지 않는다', async () => {
        createInvite.mockRejectedValue(new Error('403 FORBIDDEN - not a main user'));

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));
        await waitFor(() => expect(screen.getByText('verify-sheet:login')).toBeInTheDocument());

        fireEvent.click(screen.getByText('sheet-close'));
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('contactInvite.submit'));
        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'contactInvite.issueForbidden', variant: 'destructive' })
        );
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
    });

    it('발급이 그 외 사유로 실패하면 일반 실패 토스트를 띄운다', async () => {
        createInvite.mockRejectedValue(new Error('500 INTERNAL'));

        render(<ContactInvitePage />);
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'contactInvite.issueFailed', variant: 'destructive' })
        );
    });
});

describe('ContactInvitePage — 국가 (ADR-0044)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockInvites = [];
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockProfileAbsent = false;
        mockRouteState = null;
        findByPhone.mockReturnValue(undefined);
        sendInviteMessage.mockResolvedValue('sms');
        seedCountry();
    });

    afterEach(() => {
        Object.defineProperty(window.navigator, 'language', { value: 'en-US', configurable: true });
    });

    it('고른 국가가 invite.create에 실리고, 이력은 E.164로 남는다 (S6)', async () => {
        createInvite.mockResolvedValue({ id: 'invite-jp', deeplink: 'https://dou.chatic.io/s?code=jp' });

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByLabelText('phoneInput.countrySheetTitle'));
        fireEvent.click(screen.getByText('일본'));
        fillPhone('09012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+819012345678',
                name: '***5678',
                countryCode: 'JP',
            })
        );
        expect(findByPhone).toHaveBeenCalledWith('+819012345678');
        expect(record).toHaveBeenCalledWith(expect.anything(), {
            phone: '+819012345678',
            name: '***5678',
        });
    });

    it('국제 표기를 붙여넣으면 선택기가 따라간다 (S3)', () => {
        render(<ContactInvitePage />);
        fillPhone('+819012345678');

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toHaveValue('09012345678');
        expect(screen.getByText('+81')).toBeInTheDocument();
    });

    it('국가를 정할 수 없으면 제출이 비활성이고, 에러 문구는 띄우지 않는다 (S4)', () => {
        seedPhoneCountry();
        Object.defineProperty(window.navigator, 'language', { value: 'en', configurable: true });

        render(<ContactInvitePage />);
        fillPhone('01012345678');

        expect(screen.getByText('contactInvite.submit').closest('button')).toBeDisabled();
        expect(screen.queryByText('contactInvite.phoneInvalidFormat')).not.toBeInTheDocument();
        expect(screen.getByText('phoneInput.countryPlaceholder')).toBeInTheDocument();
    });

    it('고른 국가에 맞지 않는 번호는 예전처럼 인라인 에러다', () => {
        render(<ContactInvitePage />);
        fireEvent.click(screen.getByLabelText('phoneInput.countrySheetTitle'));
        fireEvent.click(screen.getByText('일본'));
        fillPhone('01012345678');
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.getByText('contactInvite.phoneInvalidFormat')).toBeInTheDocument();
        expect(createInvite).not.toHaveBeenCalled();
    });
});

describe('ContactInvitePage — 번호 연결 전제조건 게이트 (ADR-0042)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockInvites = [];
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockProfileAbsent = false;
        mockRouteState = null;
        findByPhone.mockReturnValue(undefined);
        sendInviteMessage.mockResolvedValue('sms');
        seedCountry();
    });

    it('번호가 없는 메인 유저도 폼 대신 유도 화면을 본다', () => {
        mockLinkedPhone = 'absent';
        render(<ContactInvitePage />);

        expect(screen.getByText('contactInvite.verifyPrompt.cta')).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('contactInvite.phonePlaceholder')).not.toBeInTheDocument();
    });

    it('메인 유저의 시트는 link 모드로 연다 — 이미 있는 세션에 번호만 건다', () => {
        mockLinkedPhone = 'absent';
        render(<ContactInvitePage />);

        fireEvent.click(screen.getByText('contactInvite.verifyPrompt.cta'));

        expect(screen.getByText('verify-sheet:link')).toBeInTheDocument();
    });

    it('연결을 마치면 유도 화면이 폼으로 바뀐다 (link$가 갱신되는 경로)', () => {
        mockLinkedPhone = 'absent';
        const { rerender } = render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.verifyPrompt.cta'));

        mockLinkedPhone = 'linked';
        fireEvent.click(screen.getByText('sheet-verified'));
        rerender(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.cta')).not.toBeInTheDocument();
        expect(screen.queryByText(/^verify-sheet:/)).not.toBeInTheDocument();
    });

    it("'unknown'은 게이트하지 않는다 — 이미 가진 번호를 다시 요구하지 않는다 (ADR-0042 §5)", () => {
        mockLinkedPhone = 'unknown';
        render(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.cta')).not.toBeInTheDocument();
    });

    it("'linked'는 예전과 같다 — 곧장 폼이다", () => {
        render(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.cta')).not.toBeInTheDocument();
    });
});

describe('ContactInvitePage — 프로필 전제조건 게이트 (ADR-0041)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockInvites = [];
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockProfileAbsent = false;
        mockRouteState = null;
        findByPhone.mockReturnValue(undefined);
        sendInviteMessage.mockResolvedValue('sms');
        seedCountry();
    });

    it('프로필이 없으면 폼도 CTA도 없이 생성 다이얼로그만 띄운다', () => {
        mockProfileAbsent = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('profile-dialog:두유 홈')).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('contactInvite.phonePlaceholder')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'contactInvite.submit' })).not.toBeInTheDocument();
    });

    it('판정 전에는 아무것도 렌더하지 않는다 — 폼이 판정을 앞지르지 못한다', () => {
        mockProfileAbsent = undefined;
        render(<ContactInvitePage />);

        expect(screen.queryByText(/^profile-dialog:/)).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('contactInvite.phonePlaceholder')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'contactInvite.submit' })).not.toBeInTheDocument();
    });

    it('게스트 게이트가 프로필보다 먼저 이긴다', () => {
        mockIsGuest = true;
        mockProfileAbsent = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('contactInvite.verifyPrompt.title')).toBeInTheDocument();
        expect(screen.queryByText(/^profile-dialog:/)).not.toBeInTheDocument();
    });

    it('번호 게이트가 프로필보다 먼저 이긴다 — 다이얼로그를 유도 화면 위에 쌓지 않는다', () => {
        mockLinkedPhone = 'absent';
        mockProfileAbsent = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('contactInvite.verifyPrompt.title')).toBeInTheDocument();
        expect(screen.queryByText(/^profile-dialog:/)).not.toBeInTheDocument();
    });

    it('번호가 연결되면 같은 상황에서 프로필 다이얼로그가 뜬다 — 억제가 아니라 순서다', () => {
        mockLinkedPhone = 'linked';
        mockProfileAbsent = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('profile-dialog:두유 홈')).toBeInTheDocument();
        expect(screen.queryByText('contactInvite.verifyPrompt.title')).not.toBeInTheDocument();
    });

    it('이탈 가드를 넘기지 않는다 — X는 곧바로 홈으로 나간다', () => {
        mockProfileAbsent = true;
        render(<ContactInvitePage />);

        expect(screen.getByText('guard:off')).toBeInTheDocument();

        fireEvent.click(screen.getByText('exit-profile'));

        expect(navigate).toHaveBeenCalledWith('/', { replace: true });
        expect(createInvite).not.toHaveBeenCalled();
    });

    it('저장하면 서버에 다시 묻지 않고 폼으로 넘어간다', () => {
        mockProfileAbsent = true;
        const { rerender } = render(<ContactInvitePage />);

        fireEvent.click(screen.getByText('save-profile'));
        rerender(<ContactInvitePage />);

        expect(markPresent).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/^profile-dialog:/)).not.toBeInTheDocument();
        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
    });

    it('프로필이 있으면 게이트 없이 곧장 폼이다', () => {
        render(<ContactInvitePage />);

        expect(screen.queryByText(/^profile-dialog:/)).not.toBeInTheDocument();
        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toBeInTheDocument();
    });
});

describe('ContactInvitePage — 재초대 모드 (ADR-0068)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockInvites = [];
        mockIsGuest = false;
        mockLinkedPhone = 'linked';
        mockProfileAbsent = false;
        mockRouteState = null;
        findByPhone.mockReturnValue(undefined);
        sendInviteMessage.mockResolvedValue('sms');
        retire.mockResolvedValue('canceled');
        seedCountry();
    });

    it('번호를 프리필한다 — 번호는 E.164에서 국가와 로컬 번호로 갈라진다', () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };

        render(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toHaveValue('01012345678');
    });

    it('번호를 모르면 빈 폼으로 시작한다', () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬' } };

        render(<ContactInvitePage />);

        expect(screen.getByPlaceholderText('contactInvite.phonePlaceholder')).toHaveValue('');
    });

    it('이름 없이 들어온 재초대는 번호 뒷자리로 가린 이름을 실어 발급한다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', phone: '+821012345678' } };
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=abc' });

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+821012345678',
                name: '***5678',
                countryCode: 'KR',
                channelId: 'ch-1',
            })
        );
    });

    it('channelId와 24시간 만료를 실어 발급하고 방으로 돌아간다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=abc' });

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() =>
            expect(createInvite).toHaveBeenCalledWith({
                phone: '+821012345678',
                name: '레몬',
                countryCode: 'KR',
                channelId: 'ch-1',
            })
        );
        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/channels/ch-1/room', { replace: true }));
    });

    it('같은 번호 다이얼로그를 띄우지 않고, 이 방의 이전 초대를 거둔 뒤 발급한다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };
        mockInvites = [{ id: 'invite-old', state: 'rejected', channelId: 'ch-1' } as never];
        findByPhone.mockReturnValue({ inviteId: 'invite-old', name: '레몬' });
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=abc' });

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.submit'));

        expect(screen.queryByText(/^reinvite-dialog:/)).not.toBeInTheDocument();
        await waitFor(() => expect(retire).toHaveBeenCalledWith(mockInvites[0]));
        await waitFor(() => expect(createInvite).toHaveBeenCalled());
        expect(retire.mock.invocationCallOrder[0]).toBeLessThan(createInvite.mock.invocationCallOrder[0]);
    });

    it('다른 방의 초대는 거두지 않는다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };
        mockInvites = [{ id: 'invite-other', state: 'pending', channelId: 'ch-other' } as never];
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=abc' });

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() => expect(createInvite).toHaveBeenCalled());
        expect(retire).not.toHaveBeenCalled();
    });

    it('retire가 도는 동안 두 번 탭해도 한 번만 발급한다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };
        mockInvites = [{ id: 'invite-old', state: 'pending', channelId: 'ch-1' } as never];
        createInvite.mockResolvedValue({ id: 'invite-new', deeplink: 'https://dou.chatic.io/s?code=abc' });
        let releaseRetire: (value: string) => void = () => undefined;
        retire.mockReturnValue(
            new Promise<string>(resolve => {
                releaseRetire = resolve;
            })
        );

        render(<ContactInvitePage />);
        const submit = screen.getByText('contactInvite.submit');
        fireEvent.click(submit);
        fireEvent.click(submit);

        await act(async () => {
            releaseRetire('canceled');
        });

        await waitFor(() => expect(createInvite).toHaveBeenCalledTimes(1));
        expect(retire).toHaveBeenCalledTimes(1);
    });

    it('retire가 409면 발급하지 않고 방으로 보낸다', async () => {
        mockRouteState = { reinvite: { channelId: 'ch-1', name: '레몬', phone: '+821012345678' } };
        mockInvites = [{ id: 'invite-old', state: 'pending', channelId: 'ch-1' } as never];
        retire.mockResolvedValue('conflict');

        render(<ContactInvitePage />);
        fireEvent.click(screen.getByText('contactInvite.submit'));

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'contactInvite.reinviteAlreadyAccepted' }));
        expect(createInvite).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith('/channels/ch-1/room', { replace: true });
    });
    describe('quick invite (dev toggle)', () => {
        it('shows no quick-issue button while the toggle is off', () => {
            render(<ContactInvitePage />);

            expect(screen.queryByText('contactInvite.quickIssue')).not.toBeInTheDocument();
        });

        it('issues to a fictional number and opens the waiting screen without the SMS composer', async () => {
            mockQuickInviteEnabled = true;
            quickIssue.mockResolvedValue({
                invite: { id: 'inv-q', deeplink: 'https://dev.example/s?code=q' },
                phone: '+12025550142',
                nationalPhone: '2025550142',
                name: 'Debug 42',
            });
            copyToClipboard.mockResolvedValue(true);
            render(<ContactInvitePage />);

            fireEvent.click(screen.getByText('contactInvite.quickIssue'));

            await waitFor(() =>
                expect(navigate).toHaveBeenCalledWith(expect.stringContaining('inv-q'), { replace: true })
            );
            expect(sendInviteMessage).not.toHaveBeenCalled();
            expect(createInvite).not.toHaveBeenCalled();
            expect(copyToClipboard).toHaveBeenCalledWith('https://dev.example/s?code=q');
            expect(toast).toHaveBeenCalledWith({
                title: 'contactInvite.quickIssueToast',
                description: 'contactInvite.quickIssueCopied',
            });
        });

        it('opens the login sheet when a quick issue is refused with 403', async () => {
            mockQuickInviteEnabled = true;
            quickIssue.mockRejectedValue(new Error('403 FORBIDDEN - not a main user'));
            render(<ContactInvitePage />);

            fireEvent.click(screen.getByText('contactInvite.quickIssue'));

            expect(await screen.findByText('verify-sheet:login')).toBeInTheDocument();
            expect(navigate).not.toHaveBeenCalled();
        });

        it('hides the quick-issue button on a re-invite into an existing room', () => {
            mockQuickInviteEnabled = true;
            mockRouteState = { reinvite: { channelId: 'ch-1', name: '친구', phone: '+821012345678' } };
            render(<ContactInvitePage />);

            expect(screen.queryByText('contactInvite.quickIssue')).not.toBeInTheDocument();
        });
    });
});
