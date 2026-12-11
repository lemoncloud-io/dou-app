import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PairingDevicesPage } from './PairingDevicesPage';

const navigate = jest.fn();
const NOW = Date.UTC(2026, 11, 8, 12);
const DAY = 86_400_000;
let mockNative = true;
let mockPaired = false;
let mockEnabled = true;
let mockGuest = false;
let mockSelected = 'default';
let devicesQuery: Record<string, unknown> = {};
let pairingsQuery: Record<string, unknown> = {};
const unlink = { mutateAsync: jest.fn().mockResolvedValue(undefined), isPending: false };
const revoke = { mutateAsync: jest.fn().mockResolvedValue(undefined), isPending: false };
const useApprovedPairings = jest.fn((_enabled: boolean) => pairingsQuery);
const toast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
        i18n: { language: 'en' },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));
jest.mock('react-router-dom', () => ({ Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div> }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useIsPairedSession: () => mockPaired,
            useSessionSelection: () => ({ selectedCloudId: mockSelected }),
            deviceDisplayName: require('@chatic/auth').deviceDisplayName,
        },
        get signIn() {
            const tab = require('@chatic/runtime-react/testing').browserSignIn();
            return mockNative ? { ...tab, sessionScope: 'device', approvesPairing: true } : tab;
        },
    })
);
jest.mock('../../../hooks', () => ({
    useDevicePairingEnabled: () => mockEnabled,
    useIsAccountGuest: () => mockGuest,
    usePairingCloudName: () => (id?: string) =>
        (({ '1000002': 'Lemon', '1000009': 'Lime' }) as Record<string, string>)[id ?? ''] ?? id ?? '',
}));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../channels/components/ConfirmDialog', () => ({
    ConfirmDialog: ({
        open,
        description,
        onConfirm,
    }: {
        open: boolean;
        description?: string;
        onConfirm: () => void;
    }) =>
        open ? (
            <div data-testid="confirm">
                <p data-testid="confirm-body">{description}</p>
                <button type="button" onClick={onConfirm}>
                    confirm
                </button>
            </div>
        ) : null,
}));
jest.mock('../hooks', () => ({
    useNow: () => NOW,
    useMyDevices: () => devicesQuery,
    useUnlinkDevice: () => unlink,
    useApprovedPairings: (enabled: boolean) => useApprovedPairings(enabled),
    useRevokePairing: () => revoke,
}));

const DEVICES = {
    list: [
        { id: 'old', kind: '', presence: 'red', lastActiveAt: NOW - 2 * DAY, current: false },
        { id: 'me', name: 'iPhone', kind: 'mobile', presence: 'green', current: true },
    ],
    at: 0,
};

const pairing = (over: Record<string, unknown>) => ({
    pairingId: 'p',
    purpose: 'web',
    client: { name: 'Chrome · macOS', platform: 'web' },
    target: { type: 'relay' },
    status: 'approved',
    ...over,
});

beforeEach(() => {
    jest.clearAllMocks();
    mockNative = true;
    mockPaired = false;
    mockEnabled = true;
    mockGuest = false;
    mockSelected = 'default';
    devicesQuery = { data: DEVICES };
    pairingsQuery = { data: { list: [] } };
});

const rowIds = () => screen.getAllByTestId(/^(device|pairing)-row-/).map(row => row.getAttribute('data-testid'));

describe('PairingDevicesPage', () => {
    it('is not for a browser guest', () => {
        mockGuest = true;
        mockNative = false;
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('redirect').textContent).toBe('/mypage');
    });

    it('names a device by its kind, never the user agent the server stored for it', () => {
        devicesQuery = {
            data: {
                list: [
                    {
                        id: 'p',
                        name: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36',
                        platform: 'ios',
                        kind: 'mobile',
                        presence: 'green',
                        current: false,
                    },
                ],
                at: 0,
            },
        };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('device-row-p').textContent).toContain('pairing.devices.kind.phone');
        expect(screen.getByTestId('device-row-p').textContent).not.toContain('Mozilla');
    });

    it('names each device by its system above the status, readable even when the server kept a user agent', () => {
        devicesQuery = {
            data: {
                list: [
                    {
                        id: 'mac',
                        name: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
                        platform: 'macos',
                        kind: 'desktop',
                        presence: 'red',
                        lastActiveAt: NOW - DAY,
                        current: false,
                    },
                    {
                        id: 'cli',
                        name: 'Mina · DoU CLI',
                        platform: 'macos',
                        kind: 'desktop',
                        presence: 'green',
                        current: false,
                    },
                    { id: 'bare', kind: 'web', presence: 'green', current: false },
                ],
                at: 0,
            },
        };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('device-row-mac').textContent).toContain('macOSyesterday');
        expect(screen.getByTestId('device-row-cli').textContent).toContain('Mina · DoU CLIpairing.devices.online');
        expect(screen.getByTestId('device-row-bare').textContent).toContain(
            'pairing.devices.kind.webpairing.devices.online'
        );
    });

    it('shows devices and QR sign-ins in one list, this device first and marked', () => {
        pairingsQuery = {
            data: {
                list: [
                    pairing({
                        pairingId: 'all',
                        claimedAt: NOW - 3 * DAY,
                        targets: [{ type: 'relay' }, { type: 'cloud', cloudId: '1000002' }],
                    }),
                    pairing({
                        pairingId: 'one',
                        client: { name: 'Safari · iPad', platform: 'web' },
                        target: { type: 'cloud', cloudId: '1000009' },
                        approvedAt: NOW - DAY,
                    }),
                ],
            },
        };
        render(<PairingDevicesPage />);

        expect(rowIds()).toEqual(['device-row-me', 'device-row-old', 'pairing-row-one', 'pairing-row-all']);
        expect(screen.getByTestId('device-row-me').textContent).toContain('pairing.devices.thisDevice');
        expect(screen.queryByTestId('device-unlink-me')).toBeNull();
        expect(screen.getByTestId('device-row-me').textContent).toContain('pairing.devices.kind.phone');
        expect(screen.getByTestId('device-row-old').textContent).toContain('pairing.devices.kind.unknown2 days ago');
        expect(screen.getByTestId('pairing-row-all').textContent).toContain(
            'pairing.devices.kind.webChrome · macOSpairing.devices.viaQr · pairing.scope.allClouds · 3 days ago'
        );
        expect(screen.getByTestId('pairing-row-one').textContent).toContain(
            'pairing.devices.kind.tabletSafari · iPadpairing.devices.viaQr · pairing.scope.cloudOnly:{"cloud":"Lime"} · yesterday'
        );
        expect(screen.getByText('pairing.devices.intro')).not.toBeNull();
    });

    it('draws a computer signed in with another device once, as its sign-in, online when it is connected', () => {
        devicesQuery = {
            data: {
                list: [
                    ...DEVICES.list,
                    { id: 'web-1', platform: 'web', kind: 'web', presence: 'green', current: false },
                ],
                at: 0,
            },
        };
        pairingsQuery = {
            data: { list: [pairing({ pairingId: 'all', deviceId: 'web-1', approvedAt: NOW, claimedAt: NOW })] },
        };
        render(<PairingDevicesPage />);

        expect(rowIds()).toEqual(['device-row-me', 'device-row-old', 'pairing-row-all']);
        expect(screen.getByTestId('pairing-row-all').textContent).toContain('pairing.devices.online');
        expect(screen.getByTestId('pairing-revoke-all')).not.toBeNull();
    });

    it('shows each device number, and none for a sign-in no device has claimed', () => {
        pairingsQuery = {
            data: {
                list: [
                    pairing({ pairingId: 'claimed', deviceId: 'web-7', approvedAt: NOW, claimedAt: NOW }),
                    pairing({ pairingId: 'lost', approvedAt: NOW - DAY }),
                ],
            },
        };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('device-row-me').textContent).toContain(
            'pairing.devices.online · pairing.devices.deviceNumber:{"id":"me"}'
        );
        expect(screen.getByTestId('device-row-old').textContent).toContain(
            '2 days ago · pairing.devices.deviceNumber:{"id":"old"}'
        );
        expect(screen.getByTestId('pairing-row-claimed').textContent).toContain(
            'pairing.devices.deviceNumber:{"id":"web-7"}'
        );
        expect(screen.getByTestId('pairing-row-lost').textContent).not.toContain('pairing.devices.deviceNumber');
    });

    it('lists an account sign-in no device finished yet, so it can still be revoked', () => {
        pairingsQuery = { data: { list: [pairing({ pairingId: 'lost', approvedAt: NOW })] } };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('pairing-row-lost').textContent).toContain('pairing.devices.waiting');
        expect(screen.getByTestId('pairing-revoke-lost')).not.toBeNull();
    });

    it('signs another device out after confirming, and says a QR sign-in can bring it back on a cloud', async () => {
        mockSelected = '1000002';
        render(<PairingDevicesPage />);

        expect(screen.getByText('pairing.devices.cloudIntro')).not.toBeNull();
        fireEvent.click(screen.getByTestId('device-unlink-old'));
        expect(screen.getByTestId('confirm-body').textContent).toBe(
            'pairing.devices.signOutBody pairing.devices.cloudDeviceNote'
        );
        fireEvent.click(screen.getByText('confirm'));

        await waitFor(() => expect(unlink.mutateAsync).toHaveBeenCalledWith('old'));
    });

    it.each([
        [{ target: { type: 'relay' } }, 'pairing.devices.signOutBody'],
        [
            { targets: [{ type: 'relay' }, { type: 'cloud', cloudId: '1000002' }] },
            'pairing.devices.signOutAllCloudsBody',
        ],
        [{ target: { type: 'cloud', cloudId: '1000002' } }, 'pairing.devices.signOutCloudBody'],
    ])('warns per scope before signing a QR sign-in out: %j', async (over, body) => {
        pairingsQuery = { data: { list: [pairing({ pairingId: 'x', claimedAt: NOW, ...over })] } };
        render(<PairingDevicesPage />);

        fireEvent.click(screen.getByTestId('pairing-revoke-x'));
        expect(screen.getByTestId('confirm-body').textContent).toBe(body);
        fireEvent.click(screen.getByText('confirm'));

        await waitFor(() => expect(revoke.mutateAsync).toHaveBeenCalledWith('x'));
    });

    it('says so in a toast when signing out fails', async () => {
        revoke.mutateAsync.mockRejectedValueOnce(new Error('boom'));
        pairingsQuery = { data: { list: [pairing({ pairingId: 'x', claimedAt: NOW })] } };
        render(<PairingDevicesPage />);

        fireEvent.click(screen.getByTestId('pairing-revoke-x'));
        fireEvent.click(screen.getByText('confirm'));

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'pairing.devices.signOutFailed', variant: 'destructive' })
        );
    });

    it('reads no QR sign-ins on a secondary device or in a browser', () => {
        mockPaired = true;
        render(<PairingDevicesPage />);
        expect(useApprovedPairings).toHaveBeenLastCalledWith(false);
    });

    it('offers a retry when the list cannot be read', () => {
        const refetch = jest.fn();
        devicesQuery = { isError: true, refetch };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('pairing-devices-error')).not.toBeNull();
        fireEvent.click(screen.getByText('pairing.code.retry'));
        expect(refetch).toHaveBeenCalled();
    });

    it('says when no device is signed in', () => {
        devicesQuery = { data: { list: [], at: 0 } };
        render(<PairingDevicesPage />);

        expect(screen.getByTestId('pairing-devices-empty').textContent).toBe('pairing.devices.noDevices');
    });
});
