import {
    EDGE_SWIPE_FULL_DURATION_MS,
    EDGE_SWIPE_MIN_DURATION_MS,
    dragOffset,
    readIntent,
    remainingDuration,
    shouldCommit,
    startsAtEdge,
    velocityOf,
} from './edgeSwipe';

describe('edge swipe', () => {
    it('starts only from the left edge', () => {
        expect(startsAtEdge(0)).toBe(true);
        expect(startsAtEdge(24)).toBe(true);
        expect(startsAtEdge(25)).toBe(false);
    });

    it('waits until the finger has clearly moved, then follows a rightward drag', () => {
        expect(readIntent(4, 2)).toBe('pending');
        expect(readIntent(14, 3)).toBe('engage');
    });

    it('leaves a vertical scroll or a leftward drag to the page', () => {
        expect(readIntent(5, 20)).toBe('abandon');
        expect(readIntent(8, 8)).toBe('pending');
        expect(readIntent(12, 14)).toBe('abandon');
        expect(readIntent(-12, 0)).toBe('abandon');
    });

    it('keeps the screen between its place and the right edge', () => {
        expect(dragOffset(-30, 390)).toBe(0);
        expect(dragOffset(120, 390)).toBe(120);
        expect(dragOffset(500, 390)).toBe(390);
    });

    it('goes back past a third of the width, or on a quick flick', () => {
        expect(shouldCommit(140, 0, 390)).toBe(true);
        expect(shouldCommit(100, 0.1, 390)).toBe(false);
        expect(shouldCommit(60, 0.8, 390)).toBe(true);
        expect(shouldCommit(20, 2, 390)).toBe(false);
    });

    it('stays when the finger was moving back left, unless past halfway', () => {
        expect(shouldCommit(180, -0.4, 390)).toBe(false);
        expect(shouldCommit(220, -0.4, 390)).toBe(true);
    });

    it('finishes the slide in the time the remaining distance takes', () => {
        expect(remainingDuration(0, 390)).toBe(EDGE_SWIPE_FULL_DURATION_MS);
        expect(remainingDuration(195, 390)).toBe(Math.round(EDGE_SWIPE_FULL_DURATION_MS / 2));
        expect(remainingDuration(380, 390)).toBe(EDGE_SWIPE_MIN_DURATION_MS);
        expect(remainingDuration(10, 0)).toBe(EDGE_SWIPE_FULL_DURATION_MS);
    });

    it('measures speed over the last 100 ms', () => {
        expect(velocityOf([])).toBe(0);
        expect(velocityOf([{ x: 10, t: 0 }])).toBe(0);
        expect(
            velocityOf([
                { x: 0, t: 0 },
                { x: 50, t: 200 },
                { x: 100, t: 250 },
                { x: 150, t: 300 },
            ])
        ).toBe(1);
    });
});
