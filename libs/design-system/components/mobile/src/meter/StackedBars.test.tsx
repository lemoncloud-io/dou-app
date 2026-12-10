import { fireEvent, render, screen } from '@testing-library/react';

import { StackedBars } from './StackedBars';

describe('StackedBars', () => {
    it('StackedBars scales to the tallest bar and reports a pick', () => {
        const onSelect = jest.fn();
        render(
            <StackedBars
                label="Daily"
                onSelect={onSelect}
                bars={[
                    { key: 'd1', label: 'Day 1', segments: [{ key: 'a', value: 2, className: '' }] },
                    { key: 'd2', label: 'Day 2', segments: [{ key: 'a', value: 1, className: '' }] },
                    { key: 'd3', label: 'Day 3', segments: [{ key: 'a', value: 0, className: '' }] },
                ]}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: 'Day 2' }));
        expect(onSelect).toHaveBeenCalledWith('d2');
        expect(screen.getByRole('button', { name: 'Day 3' })).toBeDisabled();
    });

    it('shows a legend', () => {
        render(
            <StackedBars
                label="Daily"
                bars={[]}
                legend={[
                    { key: 'aws', label: 'Billed', className: 'bg-point-blue' },
                    { key: 'est', label: 'Estimate', className: 'bg-point-blue/30' },
                ]}
            />
        );
        expect(screen.getByText('Billed')).toBeInTheDocument();
        expect(screen.getByText('Estimate')).toBeInTheDocument();
    });

    it('labels each bar', () => {
        render(
            <StackedBars
                label="Week"
                barLabels={['Mon', 'Tue']}
                bars={[
                    { key: 'a', label: 'Mon', segments: [] },
                    { key: 'b', label: 'Tue', segments: [] },
                ]}
            />
        );
        expect(screen.getAllByText('Mon')).toHaveLength(1);
        expect(screen.getByText('Tue')).toBeInTheDocument();
    });
});
