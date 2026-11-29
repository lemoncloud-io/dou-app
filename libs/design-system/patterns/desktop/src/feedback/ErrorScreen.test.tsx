import { fireEvent, render, screen } from '@testing-library/react';

import { ErrorScreen } from './ErrorScreen';

describe('ErrorScreen', () => {
    it('shows the copy it is given and runs the action', () => {
        const onAction = jest.fn();
        render(<ErrorScreen title="Broken" body="Try again." actionLabel="Reload" onAction={onAction} />);

        expect(screen.getByRole('heading', { name: 'Broken' })).toBeInTheDocument();
        expect(screen.getByText('Try again.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
        expect(onAction).toHaveBeenCalledTimes(1);
    });
});
