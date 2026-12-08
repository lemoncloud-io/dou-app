import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

let verify: Record<string, unknown>;
let screenProps: Record<string, unknown> = {};

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule());
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    AlertDialog: ({
        title,
        confirmLabel,
        onConfirm,
    }: {
        title: React.ReactNode;
        confirmLabel: string;
        onConfirm: () => void;
    }) => (
        <div role="alertdialog">
            {title}
            <button onClick={onConfirm}>{confirmLabel}</button>
        </div>
    ),
}));
jest.mock('../hooks/useCloudInviteVerify', () => ({ useCloudInviteVerify: () => verify }));
jest.mock('./InviteAcceptScreen', () => ({
    InviteAcceptScreen: (props: Record<string, unknown>) => {
        screenProps = props;
        return (
            <div>
                accept-screen
                {props.overlay as React.ReactNode}
            </div>
        );
    },
}));
jest.mock('../../components/GuestSignInButtons', () => ({
    GuestSignInButtons: () => <div>sign-in-buttons</div>,
}));
jest.mock('./InvitePhoneVerifyScreen', () => ({
    InvitePhoneVerifyScreen: ({ last4 }: { last4?: string }) => <div>verify-screen {last4}</div>,
}));

import { VerifiedInviteAcceptScreen } from './VerifiedInviteAcceptScreen';
import type { InviteInfo } from '../types';

const flowOf = (state: Record<string, unknown>) => ({
    state: { otpMisses: 0, ...state },
    fields: {},
    submit: {},
    dismissFailure: jest.fn(),
    retryAccept: jest.fn(),
});

const renderScreen = () =>
    render(
        <VerifiedInviteAcceptScreen
            info={{ cloudId: 'c1', last4: '5678' } as InviteInfo}
            invite={{} as never}
            screen={{ countdown: null, isAccepting: false, onClose: jest.fn() }}
            onLeave={jest.fn()}
        />
    );

beforeEach(() => {
    screenProps = {};
    verify = {
        active: false,
        needsPhone: true,
        flow: flowOf({ step: 'confirm' }),
        accept: jest.fn(),
        cancel: jest.fn(),
        openOwnCloud: jest.fn().mockResolvedValue(undefined),
    };
});

describe('VerifiedInviteAcceptScreen', () => {
    it('A1: says the phone is checked once and accepts through the phone check', () => {
        renderScreen();

        expect(screenProps.phoneCheckNote).toBe(true);
        expect(screenProps.onAccept).toBe(verify.accept);
        expect(screen.queryByText(/verify-screen/)).not.toBeInTheDocument();
    });

    it('A1 A15: shows the number check with the last four digits once accept is pressed', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'code' });
        renderScreen();

        expect(screen.getByText('verify-screen 5678')).toBeInTheDocument();
    });

    it('A6 X6: asks to check the number again and returns to the check', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'failed', failure: 'phoneMismatch' });
        renderScreen();

        expect(screen.getByText('inviteAcceptVerify.dialog.phoneMismatch.title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('inviteAcceptVerify.checkAgain'));
        expect((verify.flow as ReturnType<typeof flowOf>).dismissFailure).toHaveBeenCalled();
    });

    it('A8 X8: retries the same accept', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'failed', failure: 'retryAccept' });
        renderScreen();

        fireEvent.click(screen.getByText('inviteAcceptVerify.retry'));
        expect((verify.flow as ReturnType<typeof flowOf>).retryAccept).toHaveBeenCalled();
    });

    it('A11 X3: offers to open the cloud the invitee made', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'failed', failure: 'ownCloud' });
        renderScreen();

        fireEvent.click(screen.getByText('inviteAcceptVerify.openCloud'));
        expect(verify.openOwnCloud).toHaveBeenCalled();
    });

    it('A12 X12: shows one sentence for both causes of a conflict', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'failed', failure: 'memberConflict' });
        renderScreen();

        expect(screen.getByText('inviteAcceptVerify.dialog.memberConflict.title')).toBeInTheDocument();
    });

    it('A3: keeps a wrong code under the field, not in a dialog', () => {
        verify.active = true;
        verify.flow = flowOf({ step: 'code', failure: 'otpWrong' });
        renderScreen();

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('S7: offers sign-in first while signed out', () => {
        verify.signInFirst = true;
        verify.onSignedIn = jest.fn();
        renderScreen();

        expect(screenProps.signIn).toBeDefined();
    });

    it('S7: keeps the plain accept once signed in', () => {
        verify.signInFirst = false;
        renderScreen();

        expect(screenProps.signIn).toBeUndefined();
    });
});
