import {
    resolveSwipeOffset,
    resolveSwipeRelease,
    SWIPE_ACTION_WIDTH,
    SWIPE_FLICK_VELOCITY,
    SWIPE_RUBBER_LIMIT,
    swipeRevealFrame,
    swipeVelocity,
    trackSwipeSample,
} from './swipePhysics';

const ONE = SWIPE_ACTION_WIDTH;
const TWO = SWIPE_ACTION_WIDTH * 2;

describe('resolveSwipeOffset', () => {
    it('follows the finger 1:1 within a side', () => {
        expect(resolveSwipeOffset(40, ONE, TWO)).toBe(40);
        expect(resolveSwipeOffset(-100, ONE, TWO)).toBe(-100);
    });

    it('stretches past the side’s full width ever more stiffly, never past the rubber limit', () => {
        const near = resolveSwipeOffset(ONE + 20, ONE, 0) - ONE;
        const far = resolveSwipeOffset(ONE + 200, ONE, 0) - ONE;
        const farther = resolveSwipeOffset(ONE + 2000, ONE, 0) - ONE;

        expect(near).toBeGreaterThan(0);
        expect(near).toBeLessThan(20);
        expect(far).toBeGreaterThan(near);
        expect(far - near).toBeLessThan(180);
        expect(farther).toBeLessThan(SWIPE_RUBBER_LIMIT);
        expect(resolveSwipeOffset(-(TWO + 200), ONE, TWO)).toBe(-(TWO + far));
    });

    it('does not move toward a side with no actions', () => {
        expect(resolveSwipeOffset(50, 0, TWO)).toBe(0);
        expect(resolveSwipeOffset(-50, ONE, 0)).toBe(0);
    });
});

describe('resolveSwipeRelease', () => {
    it.each`
        offset         | velocity                | expected      | why
        ${ONE / 2}     | ${0}                    | ${'leading'}  | ${'a slow release past half opens'}
        ${-ONE}        | ${0}                    | ${'trailing'} | ${'half of two actions opens the trailing side'}
        ${ONE / 2 - 1} | ${0}                    | ${null}       | ${'short of half closes'}
        ${20}          | ${0.3}                  | ${'leading'}  | ${'a moving release is judged where it is heading'}
        ${50}          | ${-0.3}                 | ${null}       | ${'past half but heading back closes'}
        ${12}          | ${SWIPE_FLICK_VELOCITY} | ${'leading'}  | ${'a flick outward opens however short'}
        ${-130}        | ${SWIPE_FLICK_VELOCITY} | ${null}       | ${'a flick back closes however far'}
        ${0}           | ${2}                    | ${null}       | ${'no offset, no side'}
        ${40}          | ${2}                    | ${null}       | ${'no actions on that side'}
    `('$why', ({ offset, velocity, expected }) => {
        const leading = offset === 40 && velocity === 2 ? 0 : ONE;
        expect(resolveSwipeRelease(offset, leading, TWO, velocity)).toBe(expected);
    });
});

describe('swipeVelocity', () => {
    it('measures the last 100ms of the drag in px per ms', () => {
        let samples = trackSwipeSample([], { time: 0, x: 0 });
        samples = trackSwipeSample(samples, { time: 50, x: -10 });
        samples = trackSwipeSample(samples, { time: 120, x: -40 });
        samples = trackSwipeSample(samples, { time: 140, x: -60 });

        expect(samples.map(sample => sample.time)).toEqual([50, 120, 140]);
        expect(swipeVelocity(samples, 150)).toBeCloseTo(-50 / 90);
    });

    it('is zero when the finger rested before letting go', () => {
        const samples = [
            { time: 0, x: 0 },
            { time: 40, x: 60 },
        ];

        expect(swipeVelocity(samples, 200)).toBe(0);
    });

    it('is zero with too few samples or too little time between them to measure', () => {
        expect(swipeVelocity([{ time: 0, x: 0 }], 0)).toBe(0);
        expect(
            swipeVelocity(
                [
                    { time: 5, x: 0 },
                    { time: 9, x: 40 },
                ],
                9
            )
        ).toBe(0);
    });
});

describe('swipeRevealFrame', () => {
    it('hides every action while the row is closed', () => {
        const frame = swipeRevealFrame(0, 2, 0);

        expect(frame.opacity).toBe(0);
        expect(frame.scale).toBeLessThan(1);
        expect(frame.shift).toBe(-ONE / 2);
    });

    it('settles each action into its own slot at full width', () => {
        expect(swipeRevealFrame(TWO, 2, 0)).toEqual({ shift: 0, scale: 1, opacity: 1 });
        expect(swipeRevealFrame(TWO, 2, 1)).toEqual({ shift: ONE, scale: 1, opacity: 1 });
    });

    it('reveals the action at the screen edge first', () => {
        const edge = swipeRevealFrame(ONE / 2, 2, 0);
        const inner = swipeRevealFrame(ONE / 2, 2, 1);

        expect(edge.opacity).toBeGreaterThan(inner.opacity);
        expect(edge.scale).toBeGreaterThan(inner.scale);
    });

    it('spreads the actions apart past full width', () => {
        expect(swipeRevealFrame(TWO + 30, 2, 1).shift).toBeGreaterThan(ONE);
    });

    it('fades without scaling under reduced motion', () => {
        const frame = swipeRevealFrame(ONE / 3, 1, 0, true);

        expect(frame.scale).toBe(1);
        expect(frame.opacity).toBeGreaterThan(0);
    });
});
