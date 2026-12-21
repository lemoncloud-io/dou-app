import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNow } from './useNow';

describe('useNow', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(1_000_000);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('ticks once a second by default while active', () => {
        const { result } = renderHook(() => useNow(true));
        expect(result.current).toBe(1_000_000);

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(result.current).toBe(1_001_000);

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(result.current).toBe(1_001_000);
    });

    it('stands still while inactive and catches up the moment it is activated', () => {
        const { result, rerender } = renderHook(({ active }) => useNow(active, 1000), {
            initialProps: { active: false },
        });

        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(result.current).toBe(1_000_000);

        rerender({ active: true });
        expect(result.current).toBe(1_005_000);
    });

    it('stops ticking once it is deactivated', () => {
        const { result, rerender } = renderHook(({ active }) => useNow(active, 1000), {
            initialProps: { active: true },
        });

        rerender({ active: false });
        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(result.current).toBe(1_000_000);
    });
});
