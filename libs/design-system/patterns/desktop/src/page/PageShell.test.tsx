import { fireEvent, render, screen } from '@testing-library/react';

import { PageShell } from './PageShell';

describe('PageShell', () => {
    it('titles the page, shows the actions and calls onBack from the back button', () => {
        const onBack = jest.fn();
        render(
            <PageShell title="Account" backLabel="Settings" onBack={onBack} actions={<button>Edit</button>}>
                <p>Body</p>
            </PageShell>
        );

        expect(screen.getByRole('heading', { level: 1, name: 'Account' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
        expect(screen.getByRole('main')).toHaveTextContent('Body');

        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(onBack).toHaveBeenCalledTimes(1);
    });
});
