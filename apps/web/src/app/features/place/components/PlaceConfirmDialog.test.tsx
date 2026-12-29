import '@testing-library/jest-dom';

import { render, screen } from '@testing-library/react';

import { PlaceConfirmDialog } from './PlaceConfirmDialog';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const dialog = (isPending: boolean) => (
    <PlaceConfirmDialog
        open
        onOpenChange={jest.fn()}
        title="Leave?"
        description="You lose access."
        confirmLabel="Leave"
        onConfirm={jest.fn()}
        isPending={isPending}
        closeOnConfirm={false}
    />
);

describe('PlaceConfirmDialog', () => {
    it('keeps the name of the confirm button while a spinner replaces its label', () => {
        const { rerender } = render(dialog(false));
        const confirm = () => screen.getByRole('button', { name: 'Leave' });
        expect(confirm()).toBeEnabled();
        expect(confirm()).toHaveAttribute('aria-busy', 'false');

        rerender(dialog(true));
        expect(screen.queryByText('Leave')).not.toBeInTheDocument();
        expect(confirm()).toBeDisabled();
        expect(confirm()).toHaveAttribute('aria-busy', 'true');
    });
});
