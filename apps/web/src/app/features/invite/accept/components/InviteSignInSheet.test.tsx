import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

const mockStart = jest.fn();
let mockPending: 'google' | 'apple' | null = null;
let mockOnProviderSignedIn: () => void = () => undefined;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    BottomSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
        open ? (
            <div role="dialog" aria-label={title}>
                {children}
            </div>
        ) : null,
}));
jest.mock('../../../auth/hooks/useProviderSignIn', () => ({
    useProviderSignIn: (onSignedIn: () => void) => {
        mockOnProviderSignedIn = onSignedIn;
        return { offersGoogle: true, offersApple: true, pending: mockPending, start: mockStart };
    },
}));
jest.mock('../../../auth/components/PhoneVerifySheet', () => ({
    PhoneVerifySheet: ({ onVerified }: { onVerified: () => void }) => (
        <button type="button" onClick={onVerified}>
            phone-sheet
        </button>
    ),
}));
jest.mock('../../../mypage/components/SocialProviderIcons', () => ({
    GoogleIcon: () => null,
    AppleIcon: () => null,
}));

import { InviteSignInSheet } from './InviteSignInSheet';

const setup = (open = true) => {
    const onClose = jest.fn();
    const onSignedIn = jest.fn();
    render(<InviteSignInSheet open={open} onClose={onClose} onSignedIn={onSignedIn} />);
    return { onClose, onSignedIn };
};

beforeEach(() => {
    mockStart.mockReset();
    mockPending = null;
});

describe('InviteSignInSheet', () => {
    it('stays closed until asked', () => {
        setup(false);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('offers Google, Apple and phone as full-width white outlined buttons, with the phone note under them', () => {
        setup();

        expect(screen.getByRole('dialog', { name: 'inviteAccept.signInSheet.title' })).toBeInTheDocument();
        const buttons = screen.getAllByRole('button');
        expect(buttons.map(b => b.textContent)).toEqual([
            'inviteAccept.signInSheet.google',
            'inviteAccept.signInSheet.apple',
            'inviteAccept.signInSheet.phone',
        ]);
        for (const button of buttons) {
            expect(button.className).toContain('w-full');
            expect(button.className).toContain('bg-background');
        }
        expect(screen.getByText('inviteAccept.signInSheet.phoneNote')).toBeInTheDocument();
    });

    it('closes and carries on to the accept once a provider sign-in lands', () => {
        const { onClose, onSignedIn } = setup();

        fireEvent.click(screen.getByText('inviteAccept.signInSheet.google'));
        expect(mockStart).toHaveBeenCalledWith('google');
        mockOnProviderSignedIn();
        expect(onClose).toHaveBeenCalled();
        expect(onSignedIn).toHaveBeenCalled();
    });

    it('swaps itself for phone sign-in and carries on once the number is proved', () => {
        const { onSignedIn } = setup();

        fireEvent.click(screen.getByTestId('invite-sign-in-phone'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('phone-sheet'));
        expect(onSignedIn).toHaveBeenCalled();
    });

    it('holds every button while a sign-in runs', () => {
        mockPending = 'apple';
        setup();

        for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    });
});
