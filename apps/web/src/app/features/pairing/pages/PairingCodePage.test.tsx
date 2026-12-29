import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { runtime } from '@chatic/runtime-react';

type PairingRequestState = runtime.session.PairingRequestState;

import { AUTO_RENEWALS } from '@chatic/feature-pairing';

import { PairingCodePage } from './PairingCodePage';

const navigate = jest.fn();
const restart = jest.fn();
let mockState: PairingRequestState = { phase: 'requesting' };
let mockEnabled = true;
let mockGuest = true;
let mockLocationState: unknown = null;
let mockInOwnCloud = false;
const logoutCloudSession = jest.fn(async () => {
    mockInOwnCloud = false;
});

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));
jest.mock('react-router-dom', () => ({
    useLocation: () => ({ state: mockLocationState }),
    Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div>,
}));
jest.mock('qrcode.react', () => ({
    QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="pairing-qr" data-value={value} />,
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
let mockNative = false;
jest.mock('@chatic/design-system-primitives', () => ({ cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            usePairingRequest: () => ({ state: mockState, restart }),
            isInOwnCloudSession: () => mockInOwnCloud,
            pairingClientOf: () => ({ name: 'Chrome · macOS', platform: 'web' }),
        },
        get signIn() {
            const tab = require('@chatic/runtime-react/testing').browserSignIn();
            return mockNative ? { ...tab, sessionScope: 'device', approvesPairing: true } : tab;
        },
    })
);
jest.mock('../../../hooks', () => ({ useDevicePairingEnabled: () => mockEnabled, useIsAccountGuest: () => mockGuest }));
let mockCanGoBack = false;
jest.mock('../../../navigation', () => ({ canGoBackInApp: () => mockCanGoBack }));
jest.mock('../../../runtime/useLogoutCloudSession', () => ({
    useLogoutCloudSession: () => ({ logoutCloudSession, isLoggingOutCloudSession: false }),
}));
jest.mock('../hooks', () => ({ useNow: () => 1_000_000 - 125_000 }));
jest.mock('../components/PairingDoneView', () => ({
    PairingDoneView: (props: { approverName?: string; targets?: unknown; onStart: () => void }) => (
        <button type="button" data-testid="pairing-done" data-props={JSON.stringify(props)} onClick={props.onStart}>
            done
        </button>
    ),
}));

beforeEach(() => {
    jest.clearAllMocks();
    mockState = { phase: 'requesting' };
    mockEnabled = true;
    mockGuest = true;
    mockLocationState = null;
    mockCanGoBack = false;
    mockNative = false;
    mockInOwnCloud = false;
});

describe('PairingCodePage', () => {
    it.each([
        ['the flag is off', false, true],
        ['the session is already an account', true, false],
    ])('sends the user back to My page when %s', (_label, enabled, guest) => {
        mockEnabled = enabled;
        mockGuest = guest;
        render(<PairingCodePage />);

        expect(screen.getByTestId('redirect').textContent).toBe('/mypage');
    });

    it('asks a guest inside its own cloud to sign out of it first, then shows the code', async () => {
        mockInOwnCloud = true;
        mockState = { phase: 'waiting', code: '07344168', expiredAt: 1_000_000, pairingId: 'p-1' };
        render(<PairingCodePage />);

        expect(screen.getByTestId('pairing-in-cloud')).not.toBeNull();
        expect(screen.queryByTestId('pairing-code')).toBeNull();

        fireEvent.click(screen.getByTestId('pairing-in-cloud-signout'));

        expect(await screen.findByTestId('pairing-code')).not.toBeNull();
        expect(logoutCloudSession).toHaveBeenCalledTimes(1);
    });

    it('stays on the notice when signing out of the cloud did not take', async () => {
        mockInOwnCloud = true;
        logoutCloudSession.mockImplementationOnce(async () => undefined);
        render(<PairingCodePage />);

        fireEvent.click(screen.getByTestId('pairing-in-cloud-signout'));

        await waitFor(() => expect(logoutCloudSession).toHaveBeenCalled());
        expect(screen.getByTestId('pairing-in-cloud')).not.toBeNull();
    });

    it('shows the QR, the number for a computer without a camera and when it is renewed', () => {
        mockState = { phase: 'waiting', code: '07344168', expiredAt: 1_000_000, pairingId: 'p-1' };
        render(<PairingCodePage />);

        expect(screen.getByText('pairing.code.title')).not.toBeNull();
        expect(screen.getByTestId('pairing-code').textContent).toBe('0734 4168');
        expect(screen.getByTestId('pairing-qr').getAttribute('data-value')).toBe('07344168');
        expect(
            screen.getByRole('img', { name: 'pairing.code.qrLabel' }).contains(screen.getByTestId('pairing-qr'))
        ).toBe(true);
        expect(screen.getByTestId('pairing-remaining').textContent).toBe('pairing.code.renewsIn:{"time":"2:05"}');
        expect(screen.getByText('pairing.code.decideTitle')).not.toBeNull();
    });

    it('replaces an expired code on its own, and stops after a few to offer a button', () => {
        mockState = { phase: 'expired', code: '07344168' };
        const { rerender } = render(<PairingCodePage />);
        expect(restart).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('pairing-outcome')).toBeNull();

        for (let i = 2; i <= AUTO_RENEWALS; i++) {
            mockState = { phase: 'waiting', code: '07344168', expiredAt: 1_000_000, pairingId: `p-${i}` };
            rerender(<PairingCodePage />);
            mockState = { phase: 'expired', code: '07344168' };
            rerender(<PairingCodePage />);
        }
        expect(restart).toHaveBeenCalledTimes(AUTO_RENEWALS);

        mockState = { phase: 'waiting', code: '07344168', expiredAt: 1_000_000, pairingId: 'p-last' };
        rerender(<PairingCodePage />);
        mockState = { phase: 'expired', code: '07344168' };
        rerender(<PairingCodePage />);

        expect(restart).toHaveBeenCalledTimes(AUTO_RENEWALS);
        expect(screen.getByText('pairing.code.expired')).not.toBeNull();
        fireEvent.click(screen.getByText('pairing.code.newCode'));
        expect(restart).toHaveBeenCalledTimes(AUTO_RENEWALS + 1);
    });

    it.each([
        [{ phase: 'denied' }, 'pairing.code.denied', 'pairing.code.newCode'],
        [{ phase: 'lost' }, 'pairing.code.lost', 'pairing.code.startOver'],
        [{ phase: 'failed', status: 403 }, 'pairing.code.failed', 'pairing.code.retry'],
    ] as const)('offers a fresh start when it ends %j', (state, message, action) => {
        mockState = state as PairingRequestState;
        render(<PairingCodePage />);

        expect(screen.getByText(message)).not.toBeNull();
        fireEvent.click(screen.getByText(action));
        expect(restart).toHaveBeenCalledTimes(1);
    });

    it('shows the done screen with what was approved, and starting goes back past the login screen', () => {
        const targets = [{ type: 'relay' as const }, { type: 'cloud' as const, cloudId: '1000002' }];
        mockState = { phase: 'done', target: { type: 'relay' }, targets, approverName: 'developer' };
        mockLocationState = { returnTo: '/channels' };
        mockCanGoBack = true;
        render(<PairingCodePage />);

        const done = screen.getByTestId('pairing-done');
        expect(JSON.parse(done.getAttribute('data-props') ?? '{}')).toMatchObject({
            approverName: 'developer',
            targets,
        });
        expect(navigate).not.toHaveBeenCalled();

        fireEvent.click(done);
        expect(navigate).toHaveBeenCalledWith(-2);
    });

    it('starts on home when the screen was opened from nowhere in the app', () => {
        mockState = { phase: 'done', target: { type: 'cloud', cloudId: '1000002' } };
        render(<PairingCodePage />);

        fireEvent.click(screen.getByTestId('pairing-done'));
        expect(navigate).toHaveBeenCalledWith('/', { replace: true, transition: true, direction: 'back' });
    });
});
