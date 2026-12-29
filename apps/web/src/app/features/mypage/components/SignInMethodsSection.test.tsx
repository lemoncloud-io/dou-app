import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { SignInMethodsSection } from './SignInMethodsSection';

const attachProvider = jest.fn();
const toast = jest.fn();
const refresh = jest.fn();
let mockLinked: Record<string, unknown> = { phone: 'linked', phoneHint: '1234', social: 'absent' };
let mockProviders: string[] | null = ['google', 'apple'];

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${Object.values(o).join(',')}` : k),
    }),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        get signIn() {
            return { providerSignIn: mockProviders ? { providers: mockProviders } : null };
        },
    },
}));
jest.mock('@chatic/design-system-components-mobile', () => ({
    Button: ({ children, onClick, ...rest }: { children: React.ReactNode; onClick: () => void }) => (
        <button onClick={onClick} data-testid={(rest as { 'data-testid'?: string })['data-testid']}>
            {children}
        </button>
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ListRow: ({
        title,
        subtitle,
        trailing,
        ...rest
    }: {
        title: string;
        subtitle?: string;
        trailing?: React.ReactNode;
    }) => (
        <div data-testid={(rest as { 'data-testid'?: string })['data-testid']}>
            <span>{title}</span>
            {subtitle && <small>{subtitle}</small>}
            {trailing}
        </div>
    ),
}));
jest.mock('../../../hooks', () => ({ useLinkedAccounts: () => ({ ...mockLinked, refresh }) }));
jest.mock('../hooks', () => ({ useSocialLinks: () => ({ attachProvider }) }));
jest.mock('../../auth/components/PhoneVerifySheet', () => ({
    PhoneVerifySheet: ({ onVerified }: { onVerified: () => void }) => (
        <button onClick={onVerified}>verify phone</button>
    ),
}));
jest.mock('./LogoutDialog', () => ({
    AccountLogoutDialog: ({ open }: { open: boolean }) => (open ? <div role="alertdialog" /> : null),
}));
jest.mock('./SignInAttachSheet', () => ({
    SignInAttachSheet: ({
        phase,
        method,
        attached,
        onContinue,
        onSwitch,
    }: {
        phase: string;
        method: string;
        attached: string[];
        onContinue: () => void;
        onSwitch: () => void;
    }) => (
        <div data-testid={`sheet-${phase}`}>
            {method}:{attached.join('+')}
            <button onClick={onContinue}>continue</button>
            <button onClick={onSwitch}>switch</button>
        </div>
    ),
}));
jest.mock('./SocialProviderIcons', () => ({ AppleIcon: () => null, GoogleIcon: () => null }));

beforeEach(() => {
    jest.clearAllMocks();
    mockLinked = { phone: 'linked', phoneHint: '1234', social: 'absent' };
    mockProviders = ['google', 'apple'];
});

const attachGoogle = async () => {
    fireEvent.click(screen.getByTestId('sign-in-attach-google'));
    await act(async () => {
        fireEvent.click(screen.getByText('continue'));
    });
};

describe('SignInMethodsSection', () => {
    it('S13: shows the attached phone with its last digits and offers the rest', () => {
        render(<SignInMethodsSection />);

        expect(screen.getByTestId('sign-in-row-phone')).toHaveTextContent(
            'mypage.accountScreens.signIns.phoneHint 1234'
        );
        expect(screen.getByTestId('sign-in-row-phone')).toHaveTextContent('mypage.accountScreens.signIns.attached');
        expect(screen.getByTestId('sign-in-attach-google')).toBeInTheDocument();
        expect(screen.getByTestId('sign-in-attach-apple')).toBeInTheDocument();
    });

    it('S17: asks before attaching, then says the method now signs in too', async () => {
        attachProvider.mockResolvedValue('linked');
        render(<SignInMethodsSection />);

        fireEvent.click(screen.getByTestId('sign-in-attach-google'));
        expect(screen.getByTestId('sheet-before')).toHaveTextContent('google');
        await act(async () => {
            fireEvent.click(screen.getByText('continue'));
        });

        expect(attachProvider).toHaveBeenCalledWith('google');
        expect(screen.getByTestId('sheet-done')).toHaveTextContent('google:phone+google');
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('S17: says the method is in another account and offers to switch through logout', async () => {
        attachProvider.mockResolvedValue('elsewhere');
        render(<SignInMethodsSection />);
        await attachGoogle();

        expect(screen.getByTestId('sheet-blocked')).toBeInTheDocument();
        fireEvent.click(screen.getByText('switch'));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('closes and says it failed on any other error, and stays quiet when cancelled', async () => {
        attachProvider.mockResolvedValue('failed');
        const { unmount } = render(<SignInMethodsSection />);
        await attachGoogle();

        expect(screen.queryByTestId('sheet-before')).toBeNull();
        expect(toast).toHaveBeenCalledWith({ title: 'mypage.accountScreens.signIns.failed', variant: 'destructive' });
        unmount();

        toast.mockClear();
        attachProvider.mockResolvedValue('cancelled');
        render(<SignInMethodsSection />);
        await attachGoogle();
        expect(toast).not.toHaveBeenCalled();
        expect(screen.getByTestId('sheet-before')).toBeInTheDocument();
    });

    it('attaches a phone through the code sheet and lands on the done state', () => {
        mockLinked = { phone: 'absent', social: 'linked', socialProvider: 'google' };
        render(<SignInMethodsSection />);

        fireEvent.click(screen.getByTestId('sign-in-attach-phone'));
        fireEvent.click(screen.getByText('continue'));
        fireEvent.click(screen.getByText('verify phone'));

        expect(screen.getByTestId('sheet-done')).toHaveTextContent('phone:google+phone');
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('A3: offers no Apple next to an attached Google', () => {
        mockLinked = { phone: 'absent', social: 'linked', socialProvider: 'google' };
        render(<SignInMethodsSection />);

        expect(screen.getByTestId('sign-in-row-apple')).toHaveTextContent(
            'mypage.accountScreens.signIns.otherSocial mypage.accountScreens.signIns.method.google'
        );
        expect(screen.queryByTestId('sign-in-attach-apple')).toBeNull();
    });

    it('A4: in a browser, says Google and Apple are added in the phone app', () => {
        mockProviders = null;
        render(<SignInMethodsSection />);

        expect(screen.getByTestId('sign-in-row-google')).toHaveTextContent('mypage.accountScreens.signIns.mobileOnly');
        expect(screen.queryByTestId('sign-in-attach-google')).toBeNull();
    });

    it('hides Apple on a host that cannot sign in with it', () => {
        mockProviders = ['google'];
        render(<SignInMethodsSection />);

        expect(screen.queryByTestId('sign-in-row-apple')).toBeNull();
    });

    it('renders nothing while the profile is still loading', () => {
        mockLinked = { phone: 'unknown', social: 'unknown', isProfileLoaded: false };
        const { container } = render(<SignInMethodsSection />);

        expect(container).toBeEmptyDOMElement();
    });

    it('offers every method, claiming nothing about it, when the loaded profile carries no link state', () => {
        mockLinked = { phone: 'unknown', social: 'unknown', isProfileLoaded: true };
        render(<SignInMethodsSection />);

        for (const method of ['google', 'apple', 'phone']) {
            expect(screen.getByTestId(`sign-in-attach-${method}`)).toBeInTheDocument();
            expect(screen.getByTestId(`sign-in-row-${method}`)).not.toHaveTextContent(
                'mypage.accountScreens.signIns.notAttached'
            );
        }
    });

    it.each([
        ['with no link state', { phone: 'unknown', social: 'unknown' }],
        ['with only a phone recorded', { phone: 'linked', phoneHint: '1234', social: 'unknown' }],
    ])('offers no second social method to an account registered through one, %s', (_, state) => {
        mockLinked = { ...state, registeredWith: 'social', isProfileLoaded: true };
        render(<SignInMethodsSection />);

        for (const method of ['google', 'apple']) {
            expect(screen.queryByTestId(`sign-in-attach-${method}`)).toBeNull();
            expect(screen.getByTestId(`sign-in-row-${method}`)).toHaveTextContent(
                'mypage.accountScreens.signIns.registeredSocial'
            );
        }
    });

    it('shows the phone of an account registered by phone as linked even when no link state says so', () => {
        mockLinked = { phone: 'unknown', social: 'unknown', registeredWith: 'phone', isProfileLoaded: true };
        render(<SignInMethodsSection />);

        expect(screen.getByTestId('sign-in-row-phone')).toHaveTextContent('mypage.accountScreens.signIns.attached');
        expect(screen.queryByTestId('sign-in-attach-phone')).toBeNull();
        expect(screen.getByTestId('sign-in-attach-google')).toBeInTheDocument();
    });

    it('says the account already has a social method when the server refuses for that reason', async () => {
        mockLinked = { phone: 'unknown', social: 'unknown', isProfileLoaded: true };
        attachProvider.mockResolvedValue('typeLinked');
        render(<SignInMethodsSection />);
        await attachGoogle();

        expect(screen.queryByTestId('sheet-before')).toBeNull();
        expect(toast).toHaveBeenCalledWith({
            title: 'mypage.accountInfo.social.typeAlreadyLinked',
            variant: 'destructive',
        });
    });
});
