import { noteRewindStarted } from './stackDepth';
import {
    SWIPE_SNAPSHOT_FILL_HOLD_MS,
    SWIPE_SNAPSHOT_FILL_ID,
    fillNeeded,
    fillsSwipeSnapshots,
    installSwipeSnapshotFill,
} from './swipeSnapshotFill';

const renderPage = (elements: number) => {
    document.body.innerHTML = '<div id="root">' + '<p>row</p>'.repeat(elements) + '</div>';
};

const fillOf = () => document.getElementById(SWIPE_SNAPSHOT_FILL_ID);

const push = (idx: number, elements: number) => {
    window.history.pushState({ idx }, '');
    renderPage(elements);
};

const popTo = (idx: number, elements: number, frames = 40) => {
    window.history.replaceState({ idx }, '');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { idx } }));
    renderPage(elements);
    jest.advanceTimersByTime(frames);
};

const gesture = { edgeSwipe: 'shell' as const, setCanGoBack: () => undefined };

describe('fillNeeded', () => {
    it('fills nothing for an entry it never saw leave', () => {
        expect(fillNeeded(undefined, 10)).toBe(0);
    });

    it('fills nothing when the screen comes back at three quarters of its size or more', () => {
        expect(fillNeeded(400, 300)).toBe(0);
        expect(fillNeeded(400, 500)).toBe(0);
    });

    it('fills the gap when the screen comes back smaller', () => {
        expect(fillNeeded(400, 100)).toBe(300);
    });

    it('caps the fill', () => {
        expect(fillNeeded(100_000, 0)).toBe(20_000);
    });
});

describe('fillsSwipeSnapshots', () => {
    it('is on for iOS when WKWebView owns the swipe', () => {
        expect(fillsSwipeSnapshots({ os: 'ios', backGesture: gesture })).toBe(true);
    });

    it('is off when the page draws the swipe, on Android, and outside the app', () => {
        expect(fillsSwipeSnapshots({ os: 'ios', backGesture: { ...gesture, edgeSwipe: 'browser' } })).toBe(false);
        expect(fillsSwipeSnapshots({ os: 'android', backGesture: gesture })).toBe(false);
        expect(fillsSwipeSnapshots({ os: null, backGesture: null })).toBe(false);
    });
});

describe('installSwipeSnapshotFill', () => {
    const originalPush = window.history.pushState;
    let uninstall: () => void;

    beforeEach(() => {
        jest.useFakeTimers();
        window.history.replaceState({ idx: 0 }, '');
        renderPage(400);
        uninstall = installSwipeSnapshotFill();
    });

    afterEach(() => {
        uninstall();
        jest.useRealTimers();
        document.documentElement.removeAttribute('data-page-transition');
        document.body.innerHTML = '';
    });

    it('fills a screen that comes back smaller than it left, then takes the fill away', () => {
        push(1, 5);
        popTo(0, 5);

        const fill = fillOf();
        expect(fill?.getAttribute('aria-hidden')).toBe('true');
        expect(fill?.style.visibility).toBe('hidden');
        expect(document.body.getElementsByTagName('*').length).toBeGreaterThanOrEqual(401);

        jest.advanceTimersByTime(SWIPE_SNAPSHOT_FILL_HOLD_MS);
        expect(fillOf()).toBeNull();
    });

    it('adds nothing when the screen comes back at its size', () => {
        push(1, 3);
        popTo(0, 400);
        expect(fillOf()).toBeNull();
    });

    it('fills a screen reached by a forward swipe, measured when it was left by going back', () => {
        push(1, 300);
        popTo(0, 400);
        popTo(1, 2);
        expect(fillOf()).not.toBeNull();
    });

    it('adds nothing when the page itself started the back', () => {
        push(1, 5);
        document.documentElement.setAttribute('data-page-transition', '');
        popTo(0, 5);
        expect(fillOf()).toBeNull();
    });

    it('adds nothing on a rewind the app asked for', () => {
        push(1, 5);
        noteRewindStarted();
        popTo(0, 5);
        expect(fillOf()).toBeNull();
    });

    it('drops the fill when the next screen is pushed, and measures the screen without it', () => {
        push(1, 2);
        popTo(0, 2);
        expect(fillOf()).not.toBeNull();

        push(1, 2);
        expect(fillOf()).toBeNull();
        popTo(0, 2);
        expect(fillOf()).toBeNull();
    });

    it('adds nothing once uninstalled, even with a back already landed', () => {
        push(1, 5);
        popTo(0, 5, 0);
        uninstall();
        jest.advanceTimersByTime(40);
        expect(fillOf()).toBeNull();
        uninstall = () => undefined;
    });

    it('gives the original history.pushState back when uninstalled', () => {
        uninstall();
        expect(window.history.pushState).toBe(originalPush);
        uninstall = () => undefined;
    });
});
