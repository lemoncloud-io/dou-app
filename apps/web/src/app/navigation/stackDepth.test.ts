import {
    canGoBackInApp,
    isAppRewindLanding,
    noteAppRewindStarted,
    noteRewindStarted,
    readHistoryIndex,
} from './stackDepth';

const landRewind = () => window.dispatchEvent(new PopStateEvent('popstate'));

describe('readHistoryIndex', () => {
    it('reads the idx the router planted', () => {
        window.history.pushState({ usr: null, key: 'abc', idx: 2 }, '');

        expect(readHistoryIndex()).toBe(2);
    });

    it('gives null when there is no idx', () => {
        window.history.pushState({ someoneElse: true }, '');

        expect(readHistoryIndex()).toBeNull();
    });

    it('does not throw when there is no history state at all', () => {
        window.history.pushState(null, '');

        expect(readHistoryIndex()).toBeNull();
    });
});

describe('canGoBackInApp', () => {
    afterEach(() => jest.restoreAllMocks());

    it('is false on the app first screen', () => {
        window.history.pushState({ idx: 0 }, '');

        expect(canGoBackInApp()).toBe(false);
    });

    it('is true once the app has pushed an entry', () => {
        window.history.pushState({ idx: 1 }, '');

        expect(canGoBackInApp()).toBe(true);
    });

    it('is false when the index cannot be read', () => {
        window.history.pushState(null, '');

        expect(canGoBackInApp()).toBe(false);
    });

    it('ignores history.length, which keeps growing for the life of the WebView', () => {
        jest.spyOn(window.history, 'length', 'get').mockReturnValue(9);
        window.history.pushState({ idx: 0 }, '');

        expect(canGoBackInApp()).toBe(false);
    });
});

describe('rewinds in flight', () => {
    afterEach(() => {
        jest.useRealTimers();
        for (let i = 0; i < 3; i++) landRewind();
    });

    it('counts a rewind that has not landed yet', () => {
        window.history.pushState({ idx: 1 }, '');

        noteRewindStarted();

        expect(canGoBackInApp()).toBe(false);
    });

    it('still allows a second rewind when there are two entries behind', () => {
        window.history.pushState({ idx: 2 }, '');

        noteRewindStarted();

        expect(canGoBackInApp()).toBe(true);
    });

    it('stops counting a rewind once its popstate arrives, one per event', () => {
        window.history.pushState({ idx: 3 }, '');
        noteRewindStarted();
        noteRewindStarted();
        expect(canGoBackInApp()).toBe(true);

        noteRewindStarted();
        expect(canGoBackInApp()).toBe(false);

        landRewind();
        expect(canGoBackInApp()).toBe(true);
    });

    it('forgets a rewind that never landed', () => {
        jest.useFakeTimers();
        window.history.pushState({ idx: 1 }, '');
        noteRewindStarted();

        jest.advanceTimersByTime(999);
        expect(canGoBackInApp()).toBe(false);

        jest.advanceTimersByTime(1);
        expect(canGoBackInApp()).toBe(true);
    });
});

describe('a rewind the app started', () => {
    const landOn = (idx: number) => {
        window.history.replaceState({ idx }, '');
        const landing = isAppRewindLanding();
        landRewind();
        return landing;
    };

    beforeEach(() => {
        jest.useFakeTimers();
        window.history.pushState({ idx: 3 }, '');
    });

    afterEach(() => {
        jest.advanceTimersByTime(1000);
        jest.useRealTimers();
    });

    it('is recognised where it lands, and not before', () => {
        noteAppRewindStarted(2);

        expect(isAppRewindLanding()).toBe(false);
        expect(landOn(1)).toBe(true);
    });

    it('leaves nothing behind once it has landed', () => {
        noteAppRewindStarted(2);
        landOn(1);

        expect(landOn(1)).toBe(false);
    });

    it('does not take a back that lands somewhere else for its own, and still waits for its own', () => {
        noteAppRewindStarted(2);

        expect(landOn(2)).toBe(false);
        expect(landOn(1)).toBe(true);
    });

    it('is forgotten when it never lands', () => {
        noteAppRewindStarted(2);
        jest.advanceTimersByTime(1000);

        expect(landOn(1)).toBe(false);
    });

    it('is not what a back button, a device back or a swipe notes', () => {
        noteRewindStarted();

        expect(landOn(2)).toBe(false);
    });
});
