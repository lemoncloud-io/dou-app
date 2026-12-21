import { render, screen } from '@testing-library/react';

import { PairingApprovePage } from './PairingApprovePage';

const approval = {
    code: '07344168',
    setCode: jest.fn(),
    state: {
        step: 'confirm',
        check: {
            pairingId: 'p-1',
            purpose: 'web',
            deviceId: 'd-1',
            client: { name: 'Chrome · macOS', platform: 'web' },
            expiredAt: 1,
        },
    },
    error: null,
    refusedIds: [],
    approve: jest.fn(),
    deny: jest.fn(),
    retry: jest.fn(),
    reset: jest.fn(),
};

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));
jest.mock('react-router-dom', () => ({ Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div> }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => jest.fn(),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useIsPairedSession: () => false,
            useSessionSelection: () => ({ selectedCloudId: 'default' }),
        },
        get signIn() {
            const tab = require('@chatic/runtime-react/testing').browserSignIn();
            return { ...tab, sessionScope: 'device', approvesPairing: true };
        },
    })
);
jest.mock('../../../hooks', () => ({
    useDevicePairingEnabled: () => true,
    useIsAccountGuest: () => false,
    useCloudSessionCatalog: () => ({ clouds: [], hasCloudCatalog: true }),
    useInvitedClouds: () => ({ invitedClouds: [], hasReadInvitedClouds: true }),
    useCloudName: () => (id?: string) => id || '',
}));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useJoinedCloudList: () => ({ isSuccess: false, isError: false, isPending: true, fetchStatus: 'idle' }),
}));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../hooks', () => ({
    useNow: () => 1_000_000_000,
    usePairingApproval: () => approval,
}));
jest.mock('../lib/scanPairingQr', () => ({ scanPairingQr: jest.fn() }));
jest.mock('../../../bridge', () => ({ appBridge: { openSettings: jest.fn() } }));
jest.mock('../lib/liveQrScanner', () => ({ canScanLive: () => false }));

describe('PairingApprovePage expiry (web)', () => {
    it('says a request past its expiry has expired and turns approve and decline off, but not closing', () => {
        render(<PairingApprovePage />);

        expect(screen.getByTestId('pairing-approve-confirm')).not.toBeNull();
        expect(screen.getByTestId('pairing-approve-remaining').textContent).toBe('pairing.approve.errors.expired');
        expect(screen.getByTestId('pairing-approve-submit').hasAttribute('disabled')).toBe(true);
        expect(screen.getByTestId('pairing-approve-deny').hasAttribute('disabled')).toBe(true);
        expect(screen.getByRole('button', { name: 'common.close' }).hasAttribute('disabled')).toBe(false);
    });
});
