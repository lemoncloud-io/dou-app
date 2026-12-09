import { render, screen } from '@testing-library/react';

import { ShareBar } from './ShareBar';

describe('ShareBar', () => {
    it('fills by the share of the max and exposes it as a meter', () => {
        render(<ShareBar value={1} max={4} label="Logs" />);
        const meter = screen.getByRole('meter', { name: 'Logs' });
        expect(meter).toHaveAttribute('aria-valuenow', '1');
        expect(screen.getByTestId('share-fill')).toHaveStyle({ width: '25%' });
    });

    it('clamps out-of-range values and an empty max', () => {
        const { rerender } = render(<ShareBar value={9} max={4} label="Over" />);
        expect(screen.getByTestId('share-fill')).toHaveStyle({ width: '100%' });
        rerender(<ShareBar value={1} max={0} label="Empty" />);
        expect(screen.getByTestId('share-fill')).toHaveStyle({ width: '0%' });
    });
});
