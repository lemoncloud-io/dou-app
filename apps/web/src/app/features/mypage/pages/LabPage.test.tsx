import { fireEvent, render, screen, within } from '@testing-library/react';

import { LabPage } from './LabPage';

const openSubWebView = jest.fn();
const toast = jest.fn();
let mockDebugMode = false;
const mockHaptic = jest.fn();
const setPlaceInvite = jest.fn();
const setChatInputLock = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        settings: { get: () => 'code', useConfigValue: () => undefined },
    })
);
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('@chatic/design-system-components-mobile', () => ({
    Switch: ({
        checked,
        onCheckedChange,
        label,
    }: {
        checked: boolean;
        onCheckedChange: (on: boolean) => void;
        label: string;
    }) => (
        <button
            type="button"
            role="switch"
            aria-label={label}
            aria-checked={checked}
            onClick={() => onCheckedChange(!checked)}
        />
    ),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    MenuCard: ({ title, children }: { title?: string; children: React.ReactNode }) => (
        <section aria-label={title}>{children}</section>
    ),
    ListRow: ({
        title,
        subtitle,
        trailing,
        onClick,
    }: {
        title: string;
        subtitle?: string;
        trailing?: React.ReactNode;
        onClick?: () => void;
    }) => (
        <>
            <button type="button" onClick={onClick}>
                {title} {subtitle}
            </button>
            {trailing}
        </>
    ),
}));
jest.mock('@chatic/design-system-assets/icons', () => ({
    IconChevronRight: () => null,
}));
jest.mock('../../../bridge', () => ({
    openSubWebView: (...args: unknown[]) => openSubWebView(...args),
    resolveSubWebViewAppUrl: jest.requireActual('../../../bridge/subWebViewApps').resolveSubWebViewAppUrl,
}));
jest.mock('../../../utils/buildEnv', () => ({ isDevBuild: () => false }));
jest.mock('../../../hooks', () => ({
    useChatInputLockExperiment: () => ({ isEnabled: false, setEnabled: setChatInputLock }),
    usePlaceInviteExperiment: () => ({ isEnabled: false, setEnabled: setPlaceInvite }),
}));
jest.mock('../../../ui/components', () => ({ PageHeader: () => null }));
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));
jest.mock('../consts', () => jest.requireActual('../../../bridge/inAppPages'));
jest.mock('../../debug', () => ({
    DebugUnlockDialog: () => null,
    debugOverlayActions: { open: jest.fn() },
    useDebugMode: () => ({ isEnabled: mockDebugMode }),
    useDebugUnlock: () => ({
        isChallengeOpen: false,
        hasError: false,
        registerTap: jest.fn(),
        submitCode: jest.fn(),
        cancelChallenge: jest.fn(),
    }),
}));

describe('LabPage — cards', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockDebugMode = false;
    });

    it('keeps the switches in the Experiments card', () => {
        render(<LabPage />);

        const experiments = screen.getByRole('region', { name: 'mypage.lab.experiments' });
        expect(within(experiments).getByRole('button', { name: /^mypage\.lab\.placeInvite / })).toBeTruthy();
        expect(within(experiments).getByRole('button', { name: /^mypage\.lab\.chatInputLock / })).toBeTruthy();
    });

    it.each([[false], [true]])('lists no mini app, with debug mode %s', debugMode => {
        mockDebugMode = debugMode;
        render(<LabPage />);

        expect(screen.queryByRole('button', { name: /inAppPages/ })).toBeNull();
        expect(screen.queryByRole('region', { name: 'mypage.lab.inApp' })).toBeNull();
    });
});

describe('LabPage — experiment switches', () => {
    beforeEach(() => jest.clearAllMocks());

    it.each([
        ['mypage.lab.placeInvite', setPlaceInvite],
        ['mypage.lab.chatInputLock', setChatInputLock],
    ])('ticks as %s flips, and turns it on', (label, setEnabled) => {
        render(<LabPage />);
        fireEvent.click(screen.getByRole('switch', { name: label }));

        expect(setEnabled).toHaveBeenCalledWith(true);
        expect(mockHaptic.mock.calls).toEqual([['selection']]);
    });
});
