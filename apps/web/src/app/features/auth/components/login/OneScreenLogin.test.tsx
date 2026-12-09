import '@testing-library/jest-dom';

import type { ReactElement } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

const navigate = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count ? `${k}:${o.count}` : k) }),
    Trans: ({ i18nKey, components }: { i18nKey: string; components?: Record<string, ReactElement> }) => (
        <>
            {i18nKey}
            {Object.entries(components ?? {}).map(([name, element]) => (
                <span key={name}>{element}</span>
            ))}
        </>
    ),
}));
jest.mock('react-router-dom', () => ({ useLocation: () => ({ state: null }) }));
jest.mock('../../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../../navigation', () => ({ canGoBackInApp: () => false, readHistoryIndex: () => 0 }));
jest.mock('../../../../storage', () => ({
    deviceStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    persistStorageOver: () => undefined,
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('@chatic/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));
jest.mock('../PhoneVerifySheet', () => ({
    PhoneVerifySheet: ({ onVerified }: { onVerified: () => void }) => <button onClick={onVerified}>phone-sheet</button>,
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    BottomSheet: ({ title, children }: { title: string; children: ReactElement }) => (
        <div role="dialog">
            <h2>{title}</h2>
            {children}
        </div>
    ),
}));

let mockNative = true;
let mockPairing = true;
const mockProviderSignIn = {
    providers: ['google', 'apple'],
    start: jest.fn(),
    onResult: jest.fn(() => () => undefined),
};
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        get signIn() {
            return { providerSignIn: mockNative ? mockProviderSignIn : null };
        },
        session: {
            useLoginRelaySocial: () => ({ mutateAsync: jest.fn() }),
            createCredentialsByProvider: jest.fn(),
        },
        settings: {
            useConfigValue: (key: string) => (key === 'feature.auth.devicePairing' ? mockPairing : undefined),
        },
    },
}));

import { ROUTES } from '../../../../routes/paths';
import { usePhoneSignInMemory } from '../../stores/usePhoneSignInMemory';
import { OneScreenLogin } from './OneScreenLogin';

beforeEach(() => {
    jest.clearAllMocks();
    mockNative = true;
    mockPairing = true;
    usePhoneSignInMemory.setState({ signedInWithPhone: false });
});

describe('OneScreenLogin', () => {
    it('S1: shows Google, Apple, phone and QR on one screen with the new-or-returning line', () => {
        render(<OneScreenLogin />);

        expect(screen.getByText('oneScreenLogin.title')).toBeInTheDocument();
        expect(screen.getByTestId('login-google')).toHaveTextContent('mypageLogin.continueWithGoogle');
        expect(screen.getByTestId('login-apple')).toHaveTextContent('mypageLogin.continueWithApple');
        expect(screen.getByTestId('login-phone')).toHaveTextContent('oneScreenLogin.phone');
        expect(screen.getByTestId('login-pairing')).toHaveTextContent('oneScreenLogin.qr');
        expect(screen.getByText('oneScreenLogin.newOrReturning')).toBeInTheDocument();
        expect(screen.queryByTestId('login-email')).not.toBeInTheDocument();
    });

    it('S1: starts the native sign-in for the provider tapped', () => {
        render(<OneScreenLogin />);

        fireEvent.click(screen.getByTestId('login-apple'));

        expect(mockProviderSignIn.start).toHaveBeenCalledWith('apple');
    });

    it('S2: asks about Google and Apple before a phone sign-in, then continues with the number', () => {
        render(<OneScreenLogin />);

        fireEvent.click(screen.getByTestId('login-phone'));
        expect(screen.getByText('newAccountCheck.title')).toBeInTheDocument();
        expect(screen.queryByText('phone-sheet')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('newAccountCheck.firstTime'));
        expect(screen.getByText('phone-sheet')).toBeInTheDocument();
    });

    it('S2: signs in with Google from the question instead of making a phone account', () => {
        render(<OneScreenLogin />);

        fireEvent.click(screen.getByTestId('login-phone'));
        fireEvent.click(screen.getByText('newAccountCheck.google'));

        expect(mockProviderSignIn.start).toHaveBeenCalledWith('google');
    });

    it('S2: offers QR in a browser, where Google and Apple are not available', () => {
        mockNative = false;
        render(<OneScreenLogin />);

        expect(screen.queryByTestId('login-google')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('login-phone'));
        expect(screen.getByText('newAccountCheck.bodyQr')).toBeInTheDocument();
    });

    it('S2: goes straight to the number once this device has signed in with a phone, and remembers it', () => {
        render(<OneScreenLogin />);
        fireEvent.click(screen.getByTestId('login-phone'));
        fireEvent.click(screen.getByText('newAccountCheck.firstTime'));
        act(() => fireEvent.click(screen.getByText('phone-sheet')));

        expect(usePhoneSignInMemory.getState().signedInWithPhone).toBe(true);
        expect(navigate).toHaveBeenCalledWith(ROUTES.home, expect.objectContaining({ replace: true }));
    });

    it('S2: skips the question for a device that signed in with a phone before', () => {
        usePhoneSignInMemory.setState({ signedInWithPhone: true });
        render(<OneScreenLogin />);

        fireEvent.click(screen.getByTestId('login-phone'));

        expect(screen.queryByText('newAccountCheck.title')).not.toBeInTheDocument();
        expect(screen.getByText('phone-sheet')).toBeInTheDocument();
    });

    it('S9: opens the account help page', () => {
        render(<OneScreenLogin />);

        fireEvent.click(screen.getByTestId('login-help'));

        expect(navigate).toHaveBeenCalledWith(ROUTES.help.topic('account'));
    });

    it('hides QR when device pairing is off', () => {
        mockPairing = false;
        render(<OneScreenLogin />);

        expect(screen.queryByTestId('login-pairing')).not.toBeInTheDocument();
    });
});
