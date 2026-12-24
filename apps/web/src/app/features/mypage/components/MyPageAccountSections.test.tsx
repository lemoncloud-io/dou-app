import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { PairedSections, SignedInSections, SignedOutSections } from './MyPageAccountSections';

const navigate = jest.fn();
let mockLinked: Record<string, unknown> = { phone: 'linked', social: 'linked', socialProvider: 'google' };
let mockJoined: unknown[] | undefined = [{ id: 'j1' }, { id: 'j2' }, { id: 'j3' }];
let mockDeviceScope = true;
let mockSignInMethod: string | null = null;

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k),
    }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@chatic/runtime-react', () => ({
    accountAvatar: () => ({ kind: 'none' }),
    runtime: {
        avatar: { AvatarSource: ({ children }: any) => children(undefined) },
        session: { useSessionSignInMethod: () => mockSignInMethod },
        get signIn() {
            return {
                sessionScope: mockDeviceScope ? 'device' : 'tab',
                providerSignIn: mockDeviceScope ? { providers: ['google'] } : null,
            };
        },
    },
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    DefaultAvatar: () => null,
    Button: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
        <button onClick={onClick}>{children}</button>
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    GroupLabel: ({ label }: { label: string }) => <p>{label}</p>,
    ListRow: ({ title, subtitle, onClick }: { title: React.ReactNode; subtitle?: string; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {title}
            {subtitle && <small>{subtitle}</small>}
        </button>
    ),
}));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconCheck: () => null,
    IconChevronRight: () => null,
    IconUserOutline: () => null,
}));
jest.mock('../../../hooks', () => ({
    useLinkedAccounts: () => mockLinked,
    useMyUser: () => ({ name: 'Mina', email: 'mina@example.com' }),
}));
jest.mock('../../../hooks/useCloudAccess', () => ({ useJoinedCloudList: () => ({ data: mockJoined }) }));
jest.mock('../../../hooks/useCloudCatalog', () => ({ useCloudSessionCatalog: () => ({ clouds: [{ id: 'o1' }] }) }));
jest.mock('../../invite/components/GuestCloudSaveRow', () => ({
    DeviceOnlyCloudsCard: () => <div data-testid="device-only-card" />,
    DeviceOnlyMoveRow: () => <div data-testid="device-only-row" />,
}));

const entries = { canOpenSubscription: true, canApprovePairing: true, canListDevices: true };

beforeEach(() => {
    jest.clearAllMocks();
    mockLinked = { phone: 'linked', social: 'linked', socialProvider: 'google' };
    mockJoined = [{ id: 'j1' }, { id: 'j2' }, { id: 'j3' }];
    mockDeviceScope = true;
    mockSignInMethod = null;
});

describe('SignedOutSections', () => {
    it('S11: says it is not signed in, lists the two benefits, and signs in from the button', () => {
        const onSignIn = jest.fn();
        render(<SignedOutSections entries={entries} onSignIn={onSignIn} />);

        expect(screen.getByText('mypage.accountScreens.profile.signedOut')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.profile.onlyThisPhone')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.profile.benefitPhone')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.profile.benefitComputer')).toBeInTheDocument();
        expect(screen.getByTestId('device-only-card')).toBeInTheDocument();

        fireEvent.click(screen.getByText('mypage.accountScreens.profile.signIn'));
        expect(onSignIn).toHaveBeenCalled();
    });

    it('says "this device" in a browser tab', () => {
        mockDeviceScope = false;
        render(<SignedOutSections entries={entries} onSignIn={jest.fn()} />);

        expect(screen.getByText('mypage.accountScreens.profile.onlyThisDevice')).toBeInTheDocument();
    });

    it('S20: offers no QR sign-in for a computer while not signed in', () => {
        render(<SignedOutSections entries={entries} onSignIn={jest.fn()} />);

        expect(screen.queryByText('mypage.accountScreens.row.qrSignIn')).toBeNull();
        expect(screen.getByText('mypage.accountScreens.row.devices')).toBeInTheDocument();
    });
});

describe('SignedInSections', () => {
    it('S12: names the sign-in method in the profile and lists the attached methods', () => {
        render(<SignedInSections entries={entries} />);

        expect(
            screen.getByText(
                'mypage.accountScreens.profile.signedInWith {"method":"mypage.accountScreens.signIns.method.google"}'
            )
        ).toBeInTheDocument();
        expect(
            screen.getByText('mypage.accountScreens.signIns.method.google · mypage.accountScreens.signIns.method.phone')
        ).toBeInTheDocument();
    });

    it('S12: opens the sign-in methods screen, the clouds and the QR sign-in', () => {
        render(<SignedInSections entries={entries} />);

        fireEvent.click(screen.getByText('mypage.accountScreens.row.signIns'));
        expect(navigate).toHaveBeenLastCalledWith('/mypage/account/sign-ins');

        fireEvent.click(screen.getByText('mypage.accountScreens.row.clouds'));
        expect(navigate).toHaveBeenLastCalledWith('/mypage/cloud-manage');

        fireEvent.click(screen.getByText('mypage.accountScreens.row.qrSignIn'));
        expect(navigate).toHaveBeenLastCalledWith('/mypage/pairing/approve');
    });

    it('counts made and joined clouds, and only made ones before the joined list arrives', () => {
        const { unmount } = render(<SignedInSections entries={entries} />);
        expect(screen.getByText('mypage.accountScreens.row.cloudCounts {"owned":1,"joined":3}')).toBeInTheDocument();
        unmount();

        mockJoined = undefined;
        render(<SignedInSections entries={entries} />);
        expect(screen.getByText('mypage.accountScreens.row.cloudOwnedCount {"owned":1}')).toBeInTheDocument();
    });

    it('falls back to the email when no sign-in method is known', () => {
        mockLinked = { phone: 'absent', social: 'absent' };
        render(<SignedInSections entries={entries} />);

        expect(screen.getByText('mina@example.com')).toBeInTheDocument();
    });
});

describe('PairedSections', () => {
    it('S20: says this device signed in from the phone and ends with the phone', () => {
        render(<PairedSections entries={entries} />);

        expect(screen.getByText('mypage.accountScreens.profile.paired')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.profile.pairedNotice')).toBeInTheDocument();
        expect(screen.queryByText('mypage.accountScreens.row.signIns')).toBeNull();
    });
});

describe('My keys row', () => {
    it.each([
        ['S12 signed in', () => <SignedInSections entries={entries} />],
        ['S20 paired', () => <PairedSections entries={entries} />],
    ])('%s: opens the keys the user holds', (_state, ui) => {
        render(ui());

        fireEvent.click(screen.getByText('mypage.myKeys.entry'));

        expect(navigate).toHaveBeenLastCalledWith('/mypage/keys');
    });

    it('is not offered while signed out', () => {
        render(<SignedOutSections entries={entries} onSignIn={jest.fn()} />);

        expect(screen.queryByText('mypage.myKeys.entry')).toBeNull();
    });
});

describe('the method this sign-in used', () => {
    it.each(['google', 'apple', 'phone', 'email'])('names %s when this sign-in used it', method => {
        mockSignInMethod = method;
        mockLinked = { phone: 'linked', social: 'linked', socialProvider: 'google' };
        render(<SignedInSections entries={entries} />);

        expect(
            screen.getByText(
                `mypage.accountScreens.profile.signedInWith ${JSON.stringify({ method: `mypage.accountScreens.signIns.method.${method}` })}`
            )
        ).toBeInTheDocument();
    });

    it('says email for an email sign-in on an account that only has a phone attached', () => {
        mockSignInMethod = 'email';
        mockLinked = { phone: 'linked', social: 'absent' };
        render(<SignedInSections entries={entries} />);

        expect(screen.getByText(/signIns\.method\.email/)).toBeInTheDocument();
        expect(screen.queryByText(/signedInWith.*signIns\.method\.phone/)).toBeNull();
    });

    it('falls back to the attached methods when the session never recorded one', () => {
        mockSignInMethod = null;
        mockLinked = { phone: 'linked', social: 'absent' };
        render(<SignedInSections entries={entries} />);

        expect(screen.getByText(/signedInWith.*signIns\.method\.phone/)).toBeInTheDocument();
    });
});
