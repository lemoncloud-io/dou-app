import { render } from '@testing-library/react';

import { GlobalLoader } from './GlobalLoader';

const overlay = () => document.body.querySelector('.fixed.inset-0');

describe('GlobalLoader', () => {
    afterEach(() => {
        document.body.classList.remove('overflow-hidden');
    });

    it('renders nothing and leaves the body scrollable while not loading', () => {
        const { container } = render(<GlobalLoader isLoading={false} />);

        expect(container).toBeEmptyDOMElement();
        expect(overlay()).toBeNull();
        expect(document.body).not.toHaveClass('overflow-hidden');
    });

    it('portals the overlay into the body and locks scrolling while loading', () => {
        const { container } = render(<GlobalLoader isLoading />);

        expect(container).toBeEmptyDOMElement();
        expect(overlay()).not.toBeNull();
        expect(document.body).toHaveClass('overflow-hidden');
    });

    it('follows isLoading as it changes and unlocks on unmount', () => {
        const { rerender, unmount } = render(<GlobalLoader isLoading={false} />);

        rerender(<GlobalLoader isLoading />);
        expect(overlay()).not.toBeNull();
        expect(document.body).toHaveClass('overflow-hidden');

        rerender(<GlobalLoader isLoading={false} />);
        expect(overlay()).toBeNull();
        expect(document.body).not.toHaveClass('overflow-hidden');

        rerender(<GlobalLoader isLoading />);
        unmount();
        expect(overlay()).toBeNull();
        expect(document.body).not.toHaveClass('overflow-hidden');
    });
});
