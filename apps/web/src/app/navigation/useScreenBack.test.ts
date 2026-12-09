import { renderHook } from '@testing-library/react';

import { useScreenBack } from './useScreenBack';

jest.mock('./usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));

const navigate = jest.fn((_to: number | string, _options?: object) => Promise.resolve());

const standingAt = (depth: number) => window.history.pushState({ idx: depth }, '');

const press = (parent = '/channels/c1/room') => renderHook(() => useScreenBack(parent)).result.current();

describe('useScreenBack', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        for (let i = 0; i < 4; i++) window.dispatchEvent(new PopStateEvent('popstate'));
        standingAt(0);
    });

    it('steps back one entry when the app has one behind', () => {
        standingAt(2);

        press();

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(-1);
    });

    it('never steps past the first screen however fast it is pressed', () => {
        standingAt(2);

        press();
        press();
        press();
        press();

        expect(navigate.mock.calls).toEqual([[-1], [-1]]);
    });

    it('opens the parent screen in place when nothing is behind', () => {
        press('/');

        expect(navigate).toHaveBeenCalledWith('/', { replace: true, transition: true, direction: 'back' });
    });

    it('steps back again once the rewinds in flight have landed', () => {
        standingAt(1);

        press();
        window.dispatchEvent(new PopStateEvent('popstate'));
        standingAt(1);
        press();

        expect(navigate.mock.calls).toEqual([[-1], [-1]]);
    });
});
