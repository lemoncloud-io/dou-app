import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { MyPage } from './MyPage';

const navigate = jest.fn();
let mockNative = true;
let mockPaired = false;
let mockPairingEnabled = true;
let mockGuest = false;
let mockAccountScreens = false;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { useIsPairedSession: () => mockPaired },
        get signIn() {
            const tab = require('@chatic/runtime-react/testing').browserSignIn();
            return mockNative ? { ...tab, sessionScope: 'device', approvesPairing: true } : tab;
        },
        get checkout() {
            return mockNative ? { kind: 'store', store: 'apple' } : { kind: 'web', open: jest.fn() };
        },
        settings: {
            useConfigValue: (key: string) => (key === 'feature.auth.devicePairing' ? mockPairingEnabled : undefined),
        },
    })
);
jest.mock('@chatic/design-system-components-mobile', () => ({
    IconButton: jest.requireActual('@chatic/design-system-components-mobile').IconButton,
    DefaultAvatar: () => null,
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ListRow: ({ title, onClick }: { title: string; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {title}
        </button>
    ),
}));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconChevronRight: () => null,
    IconSettings: () => null,
    IconUserOutline: () => null,
}));
jest.mock('../../../ui/components', () => ({ BottomNavSpacer: () => null }));
jest.mock('../../../hooks', () => ({
    useIsAccountGuest: () => mockGuest,
    useMyUser: () => ({ name: 'me' }),
    useScrollChrome: jest.requireActual('../../../hooks/useScrollChrome').useScrollChrome,
}));
jest.mock('../../auth/hooks', () => ({ useNavigateToLogin: () => jest.fn() }));
jest.mock('../../../hooks/useAccountScreensEnabled', () => ({ useAccountScreensEnabled: () => mockAccountScreens }));
jest.mock('../components/MyPageAccountSections', () => ({
    SignedOutSections: ({ entries }: { entries: object }) => (
        <div data-testid="signed-out">{JSON.stringify(entries)}</div>
    ),
    SignedInSections: ({ entries }: { entries: object }) => (
        <div data-testid="signed-in">{JSON.stringify(entries)}</div>
    ),
    PairedSections: () => <div data-testid="paired" />,
}));

beforeEach(() => {
    jest.clearAllMocks();
    mockNative = true;
    mockPaired = false;
    mockPairingEnabled = true;
    mockGuest = false;
    mockAccountScreens = false;
});

describe('MyPage — web sign-in approval entry', () => {
    it('opens the approval screen inside the app', () => {
        render(<MyPage />);

        fireEvent.click(screen.getByText('pairing.entry.approve'));
        expect(navigate).toHaveBeenCalledWith('/mypage/pairing/approve');
    });

    it.each([
        ['in a browser', () => (mockNative = false)],
        ['on a secondary device', () => (mockPaired = true)],
        ['on a guest app', () => (mockGuest = true)],
        ['with the flag off', () => (mockPairingEnabled = false)],
    ])('is hidden %s', (_label, arrange) => {
        arrange();
        render(<MyPage />);

        expect(screen.queryByText('pairing.entry.approve')).toBeNull();
    });
});

describe('MyPage — devices entry', () => {
    it('opens device management for an account', () => {
        render(<MyPage />);

        fireEvent.click(screen.getByText('pairing.entry.devices'));
        expect(navigate).toHaveBeenCalledWith('/mypage/devices');
    });

    it('is there for a guest app, and not for a guest browser', () => {
        mockGuest = true;
        const { unmount } = render(<MyPage />);
        expect(screen.queryByText('pairing.entry.devices')).not.toBeNull();
        unmount();

        mockNative = false;
        render(<MyPage />);
        expect(screen.queryByText('pairing.entry.devices')).toBeNull();
    });
});

describe('MyPage — subscription entry', () => {
    it('opens the subscription list for an account', () => {
        render(<MyPage />);

        fireEvent.click(screen.getByText('mypage.subscription.hubEntry'));
        expect(navigate).toHaveBeenCalledWith('/subscription');
    });

    it('is there for a guest browser, which the website signs in itself, and not for a guest app', () => {
        mockGuest = true;
        mockNative = false;
        const { unmount } = render(<MyPage />);
        expect(screen.queryByText('mypage.subscription.hubEntry')).not.toBeNull();
        unmount();

        mockNative = true;
        render(<MyPage />);
        expect(screen.queryByText('mypage.subscription.hubEntry')).toBeNull();
    });
});

describe('MyPage — secondary device', () => {
    it('says this app is signed in through another device', () => {
        mockPaired = true;
        render(<MyPage />);

        expect(screen.getByTestId('mypage-secondary-device').textContent).toBe('pairing.secondary.notice');
    });

    it('says nothing on an ordinary sign-in or in a browser', () => {
        const { unmount } = render(<MyPage />);
        expect(screen.queryByTestId('mypage-secondary-device')).toBeNull();
        unmount();

        mockPaired = true;
        mockNative = false;
        render(<MyPage />);
        expect(screen.queryByTestId('mypage-secondary-device')).toBeNull();
    });
});

describe('MyPage — header as the cards scroll', () => {
    it('steps the title down and draws the divider once the cards move, and undoes both at the top', () => {
        const { container } = render(<MyPage />);
        const title = screen.getByRole('heading', { level: 1 });
        const header = container.querySelector('header') as HTMLElement;
        const page = container.querySelector('.overflow-y-auto') as HTMLElement;

        expect(title).toHaveAttribute('data-compact', 'false');
        expect(header).toHaveClass('border-transparent');

        page.scrollTop = 40;
        fireEvent.scroll(page);
        expect(title).toHaveAttribute('data-compact', 'true');
        expect(header).toHaveClass('border-input-border');

        page.scrollTop = 0;
        fireEvent.scroll(page);
        expect(title).toHaveAttribute('data-compact', 'false');
        expect(header).toHaveClass('border-transparent');
    });
});

describe('MyPage — account screens', () => {
    beforeEach(() => {
        mockAccountScreens = true;
    });

    it('S11: shows the signed-out sections when not signed in to an account', () => {
        mockGuest = true;
        render(<MyPage />);

        expect(screen.getByTestId('signed-out')).toBeInTheDocument();
        expect(screen.queryByText('mypage.loginPrompt')).toBeNull();
    });

    it('S12: shows the signed-in sections with the entries this host allows', () => {
        render(<MyPage />);

        expect(JSON.parse(screen.getByTestId('signed-in').textContent ?? '{}')).toEqual({
            canOpenSubscription: true,
            canApprovePairing: true,
            canListDevices: true,
        });
    });

    it('S20: a session opened by QR gets its own sections, not the account ones', () => {
        mockPaired = true;
        render(<MyPage />);

        expect(screen.getByTestId('paired')).toBeInTheDocument();
        expect(screen.queryByTestId('signed-in')).toBeNull();
        expect(screen.queryByTestId('mypage-secondary-device')).toBeNull();
    });

    it('keeps the old page with the flag off', () => {
        mockAccountScreens = false;
        render(<MyPage />);

        expect(screen.queryByTestId('signed-in')).toBeNull();
        expect(screen.getByText('mypage.cloudManage.hubEntry')).toBeInTheDocument();
    });
});
