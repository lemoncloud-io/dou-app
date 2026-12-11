import { renderHook } from '@testing-library/react';

import { useLatestHandlers } from './useLatestHandlers';

describe('useLatestHandlers', () => {
    it('keeps the same functions across renders and calls the latest handler', () => {
        const first = jest.fn((n: number) => n + 1);
        const second = jest.fn((n: number) => n + 2);
        const { result, rerender } = renderHook(({ add }) => useLatestHandlers({ add }), {
            initialProps: { add: first },
        });
        const stable = result.current;

        rerender({ add: second });

        expect(result.current).toBe(stable);
        expect(result.current.add).toBe(stable.add);
        expect(stable.add(1)).toBe(3);
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith(1);
    });
});
