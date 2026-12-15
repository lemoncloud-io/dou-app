import { OVERLAY_EXIT_TIMEOUT_MS, hasOverlay, waitForOverlayDismissal } from './overlayDismissal';

const FRAME_MS = 16;

const drainMicrotasks = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
};

const mountOverlay = (role: string, state: 'open' | 'closed' = 'open') => {
    const overlay = document.createElement('div');
    overlay.setAttribute('role', role);
    overlay.setAttribute('data-state', state);
    document.body.appendChild(overlay);
    return overlay;
};

const track = (promise: Promise<void>) => {
    const state = { settled: false, count: 0 };
    void promise.then(() => {
        state.settled = true;
        state.count += 1;
    });
    return state;
};

const afterTwoFrames = async () => {
    jest.advanceTimersByTime(FRAME_MS * 2);
    await drainMicrotasks();
};

describe('waitForOverlayDismissal', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        document.body.innerHTML = '';
    });

    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
    });

    it('resolves immediately when no overlay is on the page, so a plain navigation is not delayed', async () => {
        const wait = track(waitForOverlayDismissal());

        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('adds no more than two frames for an overlay that stays open across the navigation', async () => {
        mountOverlay('dialog');
        const wait = track(waitForOverlayDismissal());

        await drainMicrotasks();
        expect(wait.settled).toBe(false);

        await afterTwoFrames();

        expect(wait.settled).toBe(true);
    });

    it('waits for a menu closed by the same tap to leave the DOM', async () => {
        const menu = mountOverlay('menu');
        const wait = track(waitForOverlayDismissal());

        menu.setAttribute('data-state', 'closed');
        await afterTwoFrames();
        expect(wait.settled).toBe(false);

        menu.remove();
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('sees a close that commits after the first frame, as one made after an awaited request does', async () => {
        const dialog = mountOverlay('dialog');
        const wait = track(waitForOverlayDismissal());

        jest.advanceTimersByTime(FRAME_MS);
        await drainMicrotasks();
        dialog.setAttribute('data-state', 'closed');
        await afterTwoFrames();
        expect(wait.settled).toBe(false);

        dialog.remove();
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it.each(['menu', 'listbox', 'dialog', 'alertdialog'])('waits for a closing %s', async role => {
        const overlay = mountOverlay(role, 'closed');
        const wait = track(waitForOverlayDismissal());

        await afterTwoFrames();
        expect(wait.settled).toBe(false);

        overlay.remove();
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('settles when a closing overlay reopens, since it will stay on the next screen', async () => {
        const dialog = mountOverlay('dialog', 'closed');
        const wait = track(waitForOverlayDismissal());

        await afterTwoFrames();
        expect(wait.settled).toBe(false);

        dialog.setAttribute('data-state', 'open');
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('keeps holding while some other part of the page mutates', async () => {
        mountOverlay('dialog', 'closed');
        const wait = track(waitForOverlayDismissal());

        await afterTwoFrames();
        document.body.appendChild(document.createElement('span'));
        await drainMicrotasks();

        expect(wait.settled).toBe(false);
    });

    it('ignores an open overlay while another one is still leaving', async () => {
        mountOverlay('dialog');
        const menu = mountOverlay('menu', 'closed');
        const wait = track(waitForOverlayDismissal());

        await afterTwoFrames();
        expect(wait.settled).toBe(false);

        menu.remove();
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('gives up at the ceiling rather than stranding a navigation behind an overlay that never unmounts', async () => {
        mountOverlay('dialog', 'closed');
        const wait = track(waitForOverlayDismissal());

        jest.advanceTimersByTime(OVERLAY_EXIT_TIMEOUT_MS - 1);
        await drainMicrotasks();
        expect(wait.settled).toBe(false);

        jest.advanceTimersByTime(1);
        await drainMicrotasks();

        expect(wait.settled).toBe(true);
    });

    it('honours an overridden ceiling', async () => {
        mountOverlay('menu', 'closed');
        const wait = track(waitForOverlayDismissal({ timeoutMs: 50 }));

        jest.advanceTimersByTime(49);
        await drainMicrotasks();
        expect(wait.settled).toBe(false);

        jest.advanceTimersByTime(1);
        await drainMicrotasks();
        expect(wait.settled).toBe(true);
    });

    it('resolves only once, so a late unmount after the ceiling cannot double-navigate', async () => {
        const menu = mountOverlay('menu', 'closed');
        const wait = track(waitForOverlayDismissal());

        jest.advanceTimersByTime(OVERLAY_EXIT_TIMEOUT_MS);
        await drainMicrotasks();
        menu.remove();
        await drainMicrotasks();

        expect(wait.count).toBe(1);
    });
});

describe('hasOverlay', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('is false on a bare page and true with a menu, listbox or dialog mounted', () => {
        expect(hasOverlay()).toBe(false);

        mountOverlay('listbox');

        expect(hasOverlay()).toBe(true);
    });
});
