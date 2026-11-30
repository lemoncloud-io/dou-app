import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { toast, useToast } from '@chatic/design-system-primitives';

import { Toaster } from './Toaster';

describe('Toaster', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
        const { result } = renderHook(() => useToast());
        act(() => result.current.dismiss());
        act(() => void jest.advanceTimersByTime(2_000));
        jest.useRealTimers();
    });

    it('labels the region and the close button of an error with the given copy', () => {
        render(<Toaster closeLabel="Dismiss" regionLabel="Alerts" />);
        act(() => void toast({ variant: 'destructive', description: 'Could not send.' }));

        expect(screen.getByRole('region', { name: /Alerts/ })).toBeInTheDocument();
        act(() => void jest.advanceTimersByTime(30_000));
        expect(screen.getByText('Could not send.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        act(() => void jest.advanceTimersByTime(1_000));
        expect(screen.queryByText('Could not send.')).toBeNull();
    });
});
