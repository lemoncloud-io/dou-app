import { renderHook } from '@testing-library/react';

import {
    EDGE_SWIPE_ATTRIBUTE,
    EDGE_SWIPE_LEAVING_ATTRIBUTE,
    EDGE_SWIPE_TRANSITION_NAME,
    useEdgeSwipeBack,
} from './useEdgeSwipeBack';

jest.mock('./usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@lemoncloud/page-transition-core', () => ({ isViewTransitionSupported: () => supported }));
jest.mock('@chatic/runtime-react', () => {
    const { browserAppShell, fakeRuntimeModule } = require('@chatic/runtime-react/testing');
    return fakeRuntimeModule({
        get appShell() {
            return { ...browserAppShell(), backGesture: { edgeSwipe, setCanGoBack: jest.fn() } };
        },
    });
});

const navigate = jest.fn((_to: number, _options?: unknown) => Promise.resolve());
let edgeSwipe: 'shell' | 'browser' = 'browser';
let supported = true;

const touch = (type: string, x: number, y = 300) => {
    const point = { identifier: 1, clientX: x, clientY: y } as Touch;
    const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
    const list = type === 'touchend' || type === 'touchcancel' ? [] : [point];
    Object.defineProperty(event, 'touches', { value: list });
    Object.defineProperty(event, 'changedTouches', { value: [point] });
    document.body.dispatchEvent(event);
    return event;
};

const drag = (from: number, to: number, steps = 6) => {
    touch('touchstart', from);
    const moves: TouchEvent[] = [];
    for (let i = 1; i <= steps; i++) moves.push(touch('touchmove', from + ((to - from) * i) / steps));
    return moves;
};

const surface = () => document.getElementById('root') as HTMLElement;

describe('useEdgeSwipeBack', () => {
    let unmount: () => void;
    let blocked = false;

    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        edgeSwipe = 'browser';
        supported = true;
        blocked = false;
        document.body.innerHTML = '<div id="root"></div>';
        document.documentElement.removeAttribute(EDGE_SWIPE_ATTRIBUTE);
        document.documentElement.removeAttribute(EDGE_SWIPE_LEAVING_ATTRIBUTE);
        Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
        for (let i = 0; i < 3; i++) window.dispatchEvent(new PopStateEvent('popstate'));
        window.history.pushState({ idx: 2 }, '');
        unmount = renderHook(() => useEdgeSwipeBack(() => blocked)).unmount;
    });

    afterEach(() => {
        unmount();
        jest.useRealTimers();
    });

    it('moves the screen with the finger and keeps the move from the page', () => {
        const moves = drag(5, 105);

        expect(surface().style.transform).toBe('translate3d(100px, 0, 0)');
        expect(document.documentElement.hasAttribute(EDGE_SWIPE_ATTRIBUTE)).toBe(true);
        expect(moves[moves.length - 1].defaultPrevented).toBe(true);
    });

    it('goes back with the remaining slide when released past a third of the width', () => {
        drag(5, 205);
        touch('touchend', 205);

        expect(navigate).toHaveBeenCalledWith(-1, { customization: { duration: 175 } });
        expect(surface().style.transform).toBe('translate3d(200px, 0, 0)');

        window.dispatchEvent(new PopStateEvent('popstate'));

        expect(surface().style.transform).toBe('');
        expect(document.documentElement.hasAttribute(EDGE_SWIPE_ATTRIBUTE)).toBe(false);
    });

    it('slides only the screen out, so the dimmed edge is not carried over the destination', async () => {
        drag(5, 205);
        touch('touchend', 205);

        expect(surface().style.viewTransitionName).toBe(EDGE_SWIPE_TRANSITION_NAME);
        expect(document.documentElement.hasAttribute(EDGE_SWIPE_LEAVING_ATTRIBUTE)).toBe(true);

        window.dispatchEvent(new PopStateEvent('popstate'));

        expect(surface().style.viewTransitionName).toBe('');

        await Promise.resolve();
        await Promise.resolve();

        expect(document.documentElement.hasAttribute(EDGE_SWIPE_LEAVING_ATTRIBUTE)).toBe(false);
    });

    it('lets the page hear the end of a touch it was following', () => {
        const heard = jest.fn();
        document.body.addEventListener('touchend', heard);
        drag(5, 65, 20);
        touch('touchend', 65);

        expect(heard).toHaveBeenCalled();
    });

    it('keeps fixed bars where they were drawn while the screen moves', () => {
        const bar = document.createElement('nav');
        bar.className = 'fixed';
        bar.style.position = 'fixed';
        surface().appendChild(bar);
        jest.spyOn(bar, 'getBoundingClientRect').mockImplementation(
            () => ({ top: surface().style.transform ? 2400 : 700 }) as DOMRect
        );

        drag(5, 65, 20);

        expect(bar.style.translate).toBe('0 -1700px');

        touch('touchcancel', 65);
        jest.advanceTimersByTime(300);

        expect(bar.style.translate).toBe('');
    });

    it('puts the screen back if the app leaves while it is settling', () => {
        drag(5, 65, 20);
        jest.advanceTimersByTime(1000);
        touch('touchend', 65);
        unmount();
        unmount = () => undefined;

        expect(surface().style.transform).toBe('');
        expect(document.documentElement.hasAttribute(EDGE_SWIPE_ATTRIBUTE)).toBe(false);
    });

    it('slides the screen back and stays when released early', () => {
        drag(5, 65, 20);
        jest.advanceTimersByTime(1000);
        touch('touchend', 65);

        expect(navigate).not.toHaveBeenCalled();
        expect(surface().style.transform).toBe('translate3d(0px, 0, 0)');

        jest.advanceTimersByTime(300);

        expect(surface().style.transform).toBe('');
    });

    it('never goes back on a cancelled touch', () => {
        drag(5, 300);
        touch('touchcancel', 300);

        expect(navigate).not.toHaveBeenCalled();
    });

    it('lets a vertical scroll that starts at the edge through', () => {
        touch('touchstart', 5, 300);
        const move = touch('touchmove', 8, 360);
        touch('touchmove', 120, 380);

        expect(move.defaultPrevented).toBe(false);
        expect(surface().style.transform).toBe('');
    });

    it('ignores a touch that starts away from the edge', () => {
        drag(60, 300);
        touch('touchend', 300);

        expect(navigate).not.toHaveBeenCalled();
        expect(surface().style.transform).toBe('');
    });

    it('does nothing on the first screen or under an open overlay', () => {
        window.history.pushState({ idx: 0 }, '');
        drag(5, 300);
        touch('touchend', 300);

        window.history.pushState({ idx: 2 }, '');
        blocked = true;
        drag(5, 300);
        touch('touchend', 300);

        expect(navigate).not.toHaveBeenCalled();
    });

    it('slides out before going back where view transitions are missing', () => {
        supported = false;
        drag(5, 205);
        touch('touchend', 205);

        expect(surface().style.transform).toBe('translate3d(400px, 0, 0)');
        expect(navigate).not.toHaveBeenCalled();

        jest.advanceTimersByTime(300);

        expect(navigate).toHaveBeenCalledWith(-1, { transition: false });
        expect(surface().style.transform).toBe('');
    });

    it('leaves the swipe to the shell when the shell draws it', () => {
        unmount();
        edgeSwipe = 'shell';
        unmount = renderHook(() => useEdgeSwipeBack(() => false)).unmount;

        drag(5, 300);
        touch('touchend', 300);

        expect(navigate).not.toHaveBeenCalled();
        expect(surface().style.transform).toBe('');
    });

    it('listens once however many layouts ask for it', () => {
        const second = renderHook(() => useEdgeSwipeBack(() => false));

        drag(5, 205);
        touch('touchend', 205);

        expect(navigate).toHaveBeenCalledTimes(1);
        second.unmount();
    });
});
