import { render, screen } from '@testing-library/react';

import { ChartLegend } from './ChartLegend';

describe('ChartLegend', () => {
    it('lists each item with its label', () => {
        render(
            <ChartLegend
                items={[
                    { key: 'a', label: 'Logs', className: 'bg-link' },
                    { key: 'b', label: 'Estimate', className: 'bg-muted-foreground' },
                ]}
            />
        );
        expect(screen.getByText('Logs')).toBeInTheDocument();
        expect(screen.getByText('Estimate')).toBeInTheDocument();
    });
});
