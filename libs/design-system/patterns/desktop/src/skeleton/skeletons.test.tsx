import { render, screen } from '@testing-library/react';

import { PageSkeleton } from './PageSkeleton';
import { ShellSkeleton } from './ShellSkeleton';

describe('screen skeletons', () => {
    it('names the shell skeleton with the given label and draws both rails and the sidebar', () => {
        const { container } = render(<ShellSkeleton label="Loading" />);

        expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
        expect(container.querySelector('[data-shell-rail="cloud"]')).not.toBeNull();
        expect(container.querySelector('[data-shell-rail="nav"]')).not.toBeNull();
        expect(container.querySelector('[data-shell-sidebar]')).not.toBeNull();
    });

    it('names the page skeleton with the given label', () => {
        const { container } = render(<PageSkeleton label="Loading" />);

        expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
        expect(container.querySelector('[data-page-skeleton]')).not.toBeNull();
    });
});
