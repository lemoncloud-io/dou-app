import { act, renderHook } from '@testing-library/react';

import { useFontChoice } from './useFontChoice';

let stored: unknown;
const mockSet = jest.fn();
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        settings: {
            set: (...args: unknown[]) => mockSet(...args),
            useConfigValue: () => stored,
        },
    })
);

beforeEach(() => {
    jest.clearAllMocks();
    stored = undefined;
});

describe('useFontChoice', () => {
    it('reads as the DoU font when nothing has been chosen', () => {
        const { result } = renderHook(() => useFontChoice());

        expect(result.current.font).toBe('dou');
    });

    it('keeps the choice on this device and switches the screen at once', () => {
        const { result } = renderHook(() => useFontChoice());

        act(() => result.current.setFont('system'));

        expect(mockSet).toHaveBeenCalledWith('ui.font', 'system', { lane: 'local' });
        expect(document.documentElement.dataset.font).toBe('system');
    });
});
