import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule());
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    AlertDialog: (props: {
        title: React.ReactNode;
        cancelLabel?: string;
        confirmLabel: string;
        onConfirm: () => void;
        onCancel?: () => void;
        onOpenChange: (open: boolean) => void;
    }) => (
        <div role="alertdialog">
            {props.title}
            {props.cancelLabel && (
                <button
                    onClick={() => {
                        props.onCancel?.();
                        props.onOpenChange(false);
                    }}
                >
                    {props.cancelLabel}
                </button>
            )}
            <button
                onClick={() => {
                    props.onConfirm();
                    props.onOpenChange(false);
                }}
            >
                {props.confirmLabel}
            </button>
            <button onClick={() => props.onOpenChange(false)}>escape</button>
        </div>
    ),
}));

import { InviteAcceptFailureDialog } from './InviteAcceptFailureDialog';

const handlers = () => ({
    onClose: jest.fn(),
    onVerifyAgain: jest.fn(),
    onRetryVerify: jest.fn(),
    onRetry: jest.fn(),
    onOpenOwnCloud: jest.fn(),
});

describe('InviteAcceptFailureDialog', () => {
    it('X6: verifies again without leaving the invite', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="phoneMismatch" duringVerify={false} {...h} />);

        fireEvent.click(screen.getByText('inviteAcceptVerify.verifyAgain'));

        expect(h.onVerifyAgain).toHaveBeenCalledTimes(1);
        expect(h.onClose).not.toHaveBeenCalled();
    });

    it('X8: retries the accept without leaving the invite', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="retryAccept" duringVerify={false} {...h} />);

        fireEvent.click(screen.getByText('inviteAcceptVerify.retry'));

        expect(h.onRetry).toHaveBeenCalledTimes(1);
        expect(h.onClose).not.toHaveBeenCalled();
    });

    it('leaves once from Close', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="retryAccept" duringVerify={false} {...h} />);

        fireEvent.click(screen.getByText('common.close'));

        expect(h.onClose).toHaveBeenCalledTimes(1);
    });

    it('leaves when dismissed without a button', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="memberConflict" duringVerify={false} {...h} />);

        fireEvent.click(screen.getByText('escape'));

        expect(h.onClose).toHaveBeenCalledTimes(1);
    });

    it('words a failed check as a failed check, with a retry', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="network" duringVerify {...h} />);

        expect(screen.getByText('inviteAcceptVerify.dialog.verifyFailed.title')).toHaveClass('text-destructive');
        fireEvent.click(screen.getByText('inviteAcceptVerify.retry'));
        expect(h.onRetryVerify).toHaveBeenCalled();
    });

    it('does not paint an unfinished accept as an error', () => {
        render(<InviteAcceptFailureDialog failure="retryAccept" duringVerify={false} {...handlers()} />);

        expect(screen.getByText('inviteAcceptVerify.dialog.retryAccept.title')).not.toHaveClass('text-destructive');
    });

    it('X9: offers only Close for a cloud that is gone', () => {
        const h = handlers();
        render(<InviteAcceptFailureDialog failure="cloudGone" duringVerify={false} {...h} />);

        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['common.close', 'escape']);
        fireEvent.click(screen.getByText('common.close'));
        expect(h.onClose).toHaveBeenCalledTimes(1);
    });
});
