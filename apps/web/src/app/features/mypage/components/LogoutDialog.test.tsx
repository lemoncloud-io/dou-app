import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AccountLogoutDialog, approvedPairingSummary, logoutSummaryLines } from './LogoutDialog';

const navigate = jest.fn();
const listPairings = jest.fn();
const revokePairing = jest.fn();
let mockPaired = false;
let mockGuest = false;
let mockDeviceOnly = 0;

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count ? `${k} ${o.count}` : k) }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        session: { useIsPairedSession: () => mockPaired },
        signIn: { approvesPairing: true },
        data: { useRuntimeRepositories: () => ({ pairing: { listPairings, revokePairing } }) },
    },
}));
const onClose = jest.fn();
jest.mock('@chatic/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    AlertDialog: ({
        open,
        onOpenChange,
        title,
        description,
        confirmLabel,
        onConfirm,
    }: {
        open: boolean;
        onOpenChange: (open: boolean) => void;
        title: string;
        description: React.ReactNode;
        confirmLabel: string;
        onConfirm: () => void;
    }) =>
        open ? (
            <div role="alertdialog">
                <h2>{title}</h2>
                {description}
                <button
                    onClick={() => {
                        onConfirm();
                        onOpenChange(false);
                    }}
                >
                    {confirmLabel}
                </button>
            </div>
        ) : null,
}));
jest.mock('@chatic/design-system-assets/icons', () => ({ IconAlert: () => null, IconCheck: () => null }));
jest.mock('../../channels/components/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
jest.mock('../../../hooks', () => ({ useIsAccountGuest: () => mockGuest }));
jest.mock('../../../hooks/useDevicePairingEnabled', () => ({ useDevicePairingEnabled: () => true }));
jest.mock('../../invite/hooks/useJoinedCloudRows', () => ({ useDeviceOnlyCloudCount: () => mockDeviceOnly }));

const renderDialog = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AccountLogoutDialog open onClose={onClose} />
        </QueryClientProvider>
    );

beforeEach(() => {
    jest.clearAllMocks();
    mockPaired = false;
    mockGuest = false;
    mockDeviceOnly = 0;
    listPairings.mockResolvedValue({
        list: [
            { pairingId: 'p1', status: 'approved' },
            { pairingId: 'p2', status: 'approved' },
            { pairingId: 'p3', status: 'revoked' },
        ],
    });
    revokePairing.mockResolvedValue(undefined);
});

describe('logoutSummaryLines', () => {
    it('S8: keeps the account line, adds kept device-only clouds and the QR devices that log out too', () => {
        expect(logoutSummaryLines({ pairedSession: false, deviceOnlyCount: 1, pairedDeviceCount: 2 })).toEqual([
            { tone: 'keep', key: 'keepsAccount' },
            { tone: 'keep', key: 'keepsDeviceOnly', count: 1 },
            { tone: 'warn', key: 'pairedDevices', count: 2 },
        ]);
    });

    it('drops the counted lines at zero', () => {
        expect(logoutSummaryLines({ pairedSession: false, deviceOnlyCount: 0, pairedDeviceCount: 0 })).toEqual([
            { tone: 'keep', key: 'keepsAccount' },
        ]);
    });

    it('S20: a device opened by QR says only it logs out', () => {
        expect(logoutSummaryLines({ pairedSession: true, deviceOnlyCount: 3, pairedDeviceCount: 0 })).toEqual([
            { tone: 'keep', key: 'onlyThisDevice' },
        ]);
    });
});

describe('approvedPairingSummary', () => {
    it('counts devices by name, keeps the approved ids and notes a cloud approval', () => {
        expect(
            approvedPairingSummary([
                { pairingId: 'a', status: 'approved', client: { name: 'Mac' }, target: { type: 'relay' } },
                { pairingId: 'b', status: 'approved', client: { name: 'Mac' }, target: { type: 'cloud' } },
                { pairingId: 'c', status: 'revoked', client: { name: 'PC' } },
            ])
        ).toEqual({ ids: ['a', 'b'], deviceCount: 1, cloudApproval: true });
    });

    it('adds the cloud caveat only when devices log out', () => {
        expect(
            logoutSummaryLines({ pairedSession: false, deviceOnlyCount: 0, pairedDeviceCount: 1, cloudApproval: true })
        ).toContainEqual({ tone: 'warn', key: 'cloudNote' });
    });
});

describe('AccountLogoutDialog', () => {
    it('O2: counts the approved QR devices and logs them out before this one', async () => {
        mockDeviceOnly = 1;
        renderDialog();

        expect(await screen.findByText('mypage.accountScreens.logout.pairedDevices 2')).toBeInTheDocument();
        expect(screen.getByText('mypage.accountScreens.logout.keepsDeviceOnly 1')).toBeInTheDocument();

        await act(async () => {
            fireEvent.click(screen.getByText('mypage.logoutDialog.confirm'));
        });

        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/logout'));
        expect(revokePairing.mock.calls).toEqual([['p1'], ['p2']]);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
    });

    it('stays open while revoking and revokes once on a double confirm', async () => {
        const pending: Array<() => void> = [];
        revokePairing.mockImplementation(() => new Promise<void>(resolve => pending.push(resolve)));
        renderDialog();
        await screen.findByText('mypage.accountScreens.logout.pairedDevices 2');

        fireEvent.click(screen.getByText('mypage.logoutDialog.confirm'));
        fireEvent.click(screen.getByText('common.loading'));

        expect(onClose).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        expect(revokePairing).toHaveBeenCalledTimes(2);
        await act(async () => pending.forEach(resolve => resolve()));
        await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    });

    it('ignores confirm until the device list has been read', () => {
        listPairings.mockReturnValue(new Promise(() => undefined));
        renderDialog();

        fireEvent.click(screen.getByText('common.loading'));

        expect(onClose).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        expect(revokePairing).not.toHaveBeenCalled();
    });

    it('O3: still logs out when the device list cannot be read', async () => {
        listPairings.mockRejectedValue(new Error('offline'));
        renderDialog();
        await screen.findByText('mypage.logoutDialog.confirm');

        await act(async () => {
            fireEvent.click(screen.getByText('mypage.logoutDialog.confirm'));
        });

        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/logout'));
        expect(revokePairing).not.toHaveBeenCalled();
        expect(screen.queryByTestId('logout-line-pairedDevices')).toBeNull();
    });

    it('a device opened by QR asks no device list and revokes nothing', async () => {
        mockPaired = true;
        renderDialog();

        expect(screen.getByTestId('logout-line-onlyThisDevice')).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByText('mypage.logoutDialog.confirm'));
        });

        await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/logout'));
        expect(listPairings).not.toHaveBeenCalled();
    });
});
