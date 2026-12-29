import { fireEvent, render, screen } from '@testing-library/react';

import { takeScroll } from '../../../hooks/useScrollRestoration';
import { screenRenderTrace } from '../../../runtime/perf';
import { SettingsPage } from './SettingsPage';

const mockHaptic = jest.fn();
const mockNavigate = jest.fn();
const setTheme = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockNavigate,
}));
let mockNavigationType = 'POP';
jest.mock('react-router-dom', () => ({
    ...jest.requireActual('react-router-dom'),
    useNavigationType: () => mockNavigationType,
}));
const mockOpenStore = jest.fn();
let mockProfileGuest = false;
let mockAccountGuest = false;
let mockGuestCloudSave = false;
let mockDeviceOnlyCount = 0;
let mockStoreUpdate = false;
let mockAccountScreens = false;
jest.mock('@chatic/runtime-react', () => {
    const { browserAppShell, fakeRuntimeModule } = require('@chatic/runtime-react/testing');
    return fakeRuntimeModule({
        session: {
            useRuntimeProfile: () => ({ isGuest: mockProfileGuest }),
            usePairingAwareLogout: () => ({ start: jest.fn() }),
        },
        get appShell() {
            const storeUpdate = { check: jest.fn(), openStore: mockOpenStore };
            return { ...browserAppShell(), storeUpdate: mockStoreUpdate ? storeUpdate : null };
        },
    });
});
jest.mock('@chatic/design-system-components-mobile', () => ({
    Switch: ({
        checked,
        onCheckedChange,
        label,
    }: {
        checked: boolean;
        onCheckedChange: (on: boolean) => void;
        label?: string;
    }) => (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => onCheckedChange(!checked)}
        />
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ title, children }: { title?: string; children: React.ReactNode }) => (
        <section>
            {title}
            {children}
        </section>
    ),
    ListRow: ({ title, trailing, onClick }: { title: string; trailing?: React.ReactNode; onClick?: () => void }) => (
        <div>
            <button type="button" onClick={onClick}>
                {title}
            </button>
            {trailing}
        </div>
    ),
}));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconChevronRight: () => null,
    IconSpinner: () => null,
}));
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));
let mockPlatform: string | undefined;
jest.mock('../../../hooks/useDeviceInfo', () => ({
    useDeviceInfo: () => ({ deviceInfo: mockPlatform ? { platform: mockPlatform } : undefined }),
}));
jest.mock('../../../hooks/useDevicePairingEnabled', () => ({ useDevicePairingEnabled: () => false }));
jest.mock('../../../hooks/useCloudAccess', () => ({ useGuestCloudSaveEnabled: () => mockGuestCloudSave }));
jest.mock('../../../hooks/useAccountScreensEnabled', () => ({ useAccountScreensEnabled: () => mockAccountScreens }));
jest.mock('../../invite/hooks/useJoinedCloudRows', () => ({ useDeviceOnlyCloudCount: () => mockDeviceOnlyCount }));
jest.mock('../../../hooks', () => ({
    ...jest.requireActual('../../../hooks/useScrollRestoration'),
    useIsAccountGuest: () => mockAccountGuest,
    useOnboarding: () => ({ resetOnboarding: jest.fn() }),
    useTheme: () => ({ setTheme, isDarkTheme: false }),
}));
let mockUpdateAvailable = false;
jest.mock('../../appUpdate', () => ({ useAppUpdateStatus: () => ({ updateAvailable: mockUpdateAvailable }) }));
jest.mock('../../../ui/components', () => ({ PageHeader: () => null }));
let mockIconSupported = false;
jest.mock('../hooks', () => ({
    useAppIcon: () => ({ isSupported: mockIconSupported, currentIcon: null, availableIcons: [], currentIconLabel: '' }),
    useClearLocalCaches: () => ({ clearLocalCaches: jest.fn(), isClearing: false }),
    useLanguagePreference: () => ({ preference: 'system' }),
    useFontChoice: () => ({ font: 'dou' }),
}));
jest.mock('../components', () => ({
    AppIconSelectSheet: () => null,
    LanguageSelectSheet: () => null,
    FontSelectSheet: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="listbox">fonts</div> : null),
    PairingLogoutDialog: () => <div data-testid="pairing-logout" />,
    AccountLogoutDialog: ({ open }: { open: boolean }) => (open ? <div role="alertdialog">account</div> : null),
    LogoutDialog: ({ isOpen, description }: { isOpen: boolean; description?: string }) =>
        isOpen ? <div role="dialog">{description}</div> : null,
}));

beforeEach(() => {
    jest.clearAllMocks();
    mockStoreUpdate = false;
    mockPlatform = undefined;
    mockUpdateAvailable = false;
    mockIconSupported = false;
    mockProfileGuest = false;
    mockAccountGuest = false;
    mockGuestCloudSave = false;
    mockDeviceOnlyCount = 0;
    mockAccountScreens = false;
    mockNavigationType = 'POP';
    takeScroll('mypage-settings');
});

describe('SettingsPage — logout and the account session', () => {
    it('K2: has no logout when no account is signed in, even inside an invited cloud', () => {
        mockGuestCloudSave = true;
        mockAccountGuest = true;
        render(<SettingsPage />);

        expect(screen.queryByText('mypage.logout')).toBeNull();
    });

    it('K3: has a logout when an account is signed in, whatever the cloud user is', () => {
        mockGuestCloudSave = true;
        mockProfileGuest = true;
        render(<SettingsPage />);

        expect(screen.getByText('mypage.logout')).toBeTruthy();
    });

    it('K4: the confirm says the clouds joined without sign-in stay usable', () => {
        mockGuestCloudSave = true;
        mockDeviceOnlyCount = 1;
        render(<SettingsPage />);

        fireEvent.click(screen.getByText('mypage.logout'));

        expect(screen.getByRole('dialog').textContent).toBe('guestCloud.logoutKeeps');
    });

    it('H1: keeps the logout rule and the plain confirm with the flag off', () => {
        mockAccountGuest = true;
        mockDeviceOnlyCount = 1;
        render(<SettingsPage />);

        fireEvent.click(screen.getByText('mypage.logout'));

        expect(screen.getByRole('dialog').textContent).toBe('');
    });
});

describe('SettingsPage — account screens logout', () => {
    it('S8: opens the one logout dialog and drops the separate pairing dialog', () => {
        mockAccountScreens = true;
        render(<SettingsPage />);

        expect(screen.queryByTestId('pairing-logout')).toBeNull();
        fireEvent.click(screen.getByText('mypage.logout'));

        expect(screen.getByRole('alertdialog').textContent).toBe('account');
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('S20: no logout when no account is signed in, with only this flag on', () => {
        mockAccountScreens = true;
        mockAccountGuest = true;
        render(<SettingsPage />);

        expect(screen.queryByText('mypage.logout')).toBeNull();
    });
});

describe('SettingsPage — font', () => {
    it('shows the font in use and opens the font sheet', () => {
        render(<SettingsPage />);
        expect(screen.getByText('mypage.font.dou')).toBeTruthy();
        expect(screen.queryByRole('listbox')).toBeNull();

        fireEvent.click(screen.getByText('mypage.fontSettings'));

        expect(screen.getByRole('listbox')).toBeTruthy();
    });
});

describe('SettingsPage — haptics', () => {
    it('ticks as dark mode flips, and switches the theme', () => {
        render(<SettingsPage />);
        fireEvent.click(screen.getByRole('switch', { name: 'mypage.darkMode' }));

        expect(setTheme).toHaveBeenCalledWith('dark');
        expect(mockHaptic.mock.calls).toEqual([['selection']]);
    });

    it('warns as the logout confirm opens', () => {
        render(<SettingsPage />);
        expect(screen.queryByRole('dialog')).toBeNull();

        fireEvent.click(screen.getByText('mypage.logout'));

        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(mockHaptic.mock.calls).toEqual([['warning']]);
    });
});

describe('SettingsPage — the version row', () => {
    it('opens the store listing through the frame that found the newer build', () => {
        mockStoreUpdate = true;
        mockPlatform = 'ios';
        mockUpdateAvailable = true;
        render(<SettingsPage />);

        fireEvent.click(screen.getByText('mypage.appVersion'));

        expect(mockOpenStore).toHaveBeenCalledTimes(1);
    });

    it('goes nowhere while no update is pending', () => {
        mockStoreUpdate = true;
        mockPlatform = 'ios';
        render(<SettingsPage />);

        fireEvent.click(screen.getByText('mypage.appVersion'));

        expect(mockOpenStore).not.toHaveBeenCalled();
    });
});

describe('SettingsPage — the app icon row', () => {
    it('shows once the frame says this device can change its icon', () => {
        mockIconSupported = true;
        render(<SettingsPage />);

        expect(screen.getByText('mypage.appIconSettings')).toBeTruthy();
    });

    it('stays hidden where the icon cannot be changed', () => {
        render(<SettingsPage />);

        expect(screen.queryByText('mypage.appIconSettings')).toBeNull();
    });
});

describe('SettingsPage — help', () => {
    it.each([
        ['signed in', false],
        ['signed out', true],
    ])('%s: Help is the first support item and opens /help', (_state, guest) => {
        mockAccountScreens = true;
        mockAccountGuest = guest;
        render(<SettingsPage />);

        const help = screen.getByText('mypage.settings.help');
        const feedback = screen.getByText('mypage.feedback');
        expect(help.compareDocumentPosition(feedback) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(help.closest('section')?.textContent).toContain('mypage.settings.sections.support');
        fireEvent.click(help);

        expect(mockNavigate).toHaveBeenLastCalledWith('/help');
    });

    it('is not offered without the account screens flag', () => {
        render(<SettingsPage />);

        expect(screen.queryByText('mypage.settings.help')).toBeNull();
    });
});

describe('SettingsPage — screen_render', () => {
    it('has its content on its first commit and reads no cache', () => {
        const committed = jest.spyOn(screenRenderTrace, 'committed');
        render(<SettingsPage />);

        expect(committed.mock.calls).toEqual([['/mypage/settings', true, false]]);
        committed.mockRestore();
    });
});

describe('SettingsPage — scroll position', () => {
    beforeEach(() => {
        jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
        jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500);
    });
    afterEach(() => jest.restoreAllMocks());

    const scrollPort = (view: ReturnType<typeof render>) => view.getByTestId('settings-scroll-area');
    const leaveAt = (top: number) => {
        const view = render(<SettingsPage />);
        scrollPort(view).scrollTop = top;
        fireEvent.scroll(scrollPort(view));
        view.unmount();
    };

    it('lands at the offset it left when it is returned to', () => {
        leaveAt(640);

        expect(scrollPort(render(<SettingsPage />)).scrollTop).toBe(640);
    });

    it('starts at the top when it is entered anew', () => {
        leaveAt(640);

        mockNavigationType = 'PUSH';
        expect(scrollPort(render(<SettingsPage />)).scrollTop).toBe(0);
    });
});
