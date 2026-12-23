import { act, fireEvent, render, screen } from '@testing-library/react';

import { ShareScopeSheet } from './ShareScopeSheet';

const mockSwitchCloud = jest.fn();
const mockSwitchSite = jest.fn();
const mockLogoutCloud = jest.fn();
const mockToast = jest.fn();
let mockSelection: { selectedCloudId: string | null; selectedSiteId: string | null };

jest.mock('@chatic/runtime-react', () => ({
    RELAY_CLOUD_ID: '1000000',
    runtime: {
        session: {
            useSessionSelection: () => mockSelection,
            usePairedCloudIds: () => ['3000'],
            useSwitchCloudSession: () => ({ switchCloud: mockSwitchCloud, isPending: false }),
        },
    },
}));
jest.mock('@chatic/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: (...args: unknown[]) => mockToast(...args) }),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    BottomSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
        open ? (
            <div role="dialog" aria-label={title}>
                {children}
            </div>
        ) : null,
    GroupLabel: ({ label }: { label: string }) => <p>{label}</p>,
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../../../hooks', () => ({
    useActiveCloudPlaces: () => ({
        places: [
            { id: '10001', cid: '2000', name: 'Lobby' },
            { id: '10002', cid: '2000', name: 'Studio' },
        ],
        isLoading: false,
    }),
    useCloudName: () => (cloudId: string) => ({ '2000': 'Acme', '3000': 'Paired' })[cloudId] ?? cloudId,
    useCloudSessionCatalog: () => ({ clouds: [{ id: '2000', status: 'active' }] }),
    useInvitedClouds: () => ({ invitedClouds: [] }),
}));
jest.mock('../../../runtime/useLogoutCloudSession', () => ({
    useLogoutCloudSession: () => ({ logoutCloudSession: mockLogoutCloud, isLoggingOutCloudSession: false }),
}));
jest.mock('../../../runtime/useSiteSwitch', () => ({
    useSiteSwitch: () => ({ switchSite: mockSwitchSite, isSwitching: false }),
}));
jest.mock('../../../utils', () => ({
    resolvePlaceDisplayName: (place: { name: string }) => place.name,
}));

const renderSheet = () => {
    const onOpenChange = jest.fn();
    render(<ShareScopeSheet open onOpenChange={onOpenChange} />);
    return onOpenChange;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockSelection = { selectedCloudId: '2000', selectedSiteId: '10001' };
    mockSwitchCloud.mockResolvedValue(undefined);
    mockSwitchSite.mockResolvedValue(undefined);
    mockLogoutCloud.mockResolvedValue(undefined);
});

describe('ShareScopeSheet', () => {
    it('lists DoU Home, joined and paired clouds, and the current cloud places, marking the current ones', () => {
        renderSheet();

        const clouds = screen.getByRole('radiogroup', { name: 'share.scope.clouds' });
        const cloudRows = Array.from(clouds.querySelectorAll('[role="radio"]'));
        expect(cloudRows.map(row => row.textContent)).toEqual(['cloudSessionSheet.douHome', 'Acme', 'Paired']);
        expect(screen.getByRole('radio', { name: 'Acme' }).getAttribute('aria-checked')).toBe('true');
        expect(screen.getByRole('radio', { name: 'Lobby' }).getAttribute('aria-checked')).toBe('true');
        expect(screen.getByRole('radio', { name: 'Studio' }).getAttribute('aria-checked')).toBe('false');
    });

    it('switches the place and closes', async () => {
        const onOpenChange = renderSheet();

        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Studio' })));

        expect(mockSwitchSite).toHaveBeenCalledWith('10002');
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('switches the cloud and stays open so a place can be picked next', async () => {
        const onOpenChange = renderSheet();

        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Paired' })));

        expect(mockSwitchCloud).toHaveBeenCalledWith('3000');
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('leaves the cloud session for DoU Home and closes', async () => {
        const onOpenChange = renderSheet();

        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'cloudSessionSheet.douHome' })));

        expect(mockLogoutCloud).toHaveBeenCalled();
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('shows no places on DoU Home', () => {
        mockSelection = { selectedCloudId: null, selectedSiteId: null };
        renderSheet();

        expect(screen.queryByRole('radiogroup', { name: 'share.scope.places' })).toBeNull();
    });

    it('says so when the switch fails and stays open', async () => {
        mockSwitchCloud.mockRejectedValue(new Error('refused'));
        const onOpenChange = renderSheet();

        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'Paired' })));

        expect(mockToast).toHaveBeenCalledWith({ title: 'share.scope.switchFailed' });
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});
