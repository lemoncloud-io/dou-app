import { SPRING_FRAME_MS, sampleTrajectory, springTrajectory } from './spring';

const SNAP = { stiffness: 420, damping: 36 };

describe('springTrajectory', () => {
    it('starts where it is and ends exactly on the target', () => {
        const { positions, durationMs } = springTrajectory({ from: -40, to: -144, ...SNAP });

        expect(positions[0]).toBe(-40);
        expect(positions[positions.length - 1]).toBe(-144);
        expect(durationMs).toBeCloseTo((positions.length - 1) * SPRING_FRAME_MS);
        expect(durationMs).toBeGreaterThan(100);
        expect(durationMs).toBeLessThan(800);
    });

    it('carries the release velocity: a fling toward the target moves further on the first frame', () => {
        const still = springTrajectory({ from: -40, to: -144, ...SNAP });
        const flung = springTrajectory({ from: -40, to: -144, velocity: -1.2, ...SNAP });

        expect(flung.positions[1]).toBeLessThan(still.positions[1]);
    });

    it('lets a fling against the target keep going briefly before it turns back', () => {
        const { positions } = springTrajectory({ from: -60, to: 0, velocity: -1, ...SNAP });

        expect(positions[1]).toBeLessThan(-60);
        expect(positions[positions.length - 1]).toBe(0);
    });

    it('may pass the target when overshoot is allowed', () => {
        const { positions } = springTrajectory({ from: 0, to: -144, velocity: -2, stiffness: 420, damping: 20 });

        expect(Math.min(...positions)).toBeLessThan(-144);
    });

    it('never crosses the target when overshoot is off', () => {
        const { positions } = springTrajectory({
            from: -144,
            to: 0,
            velocity: 2,
            stiffness: 420,
            damping: 20,
            overshoot: false,
        });

        expect(positions.every(position => position <= 0)).toBe(true);
        expect(positions[positions.length - 1]).toBe(0);
    });

    it('is a single frame when already at rest on the target', () => {
        expect(springTrajectory({ from: 72, to: 72, ...SNAP })).toEqual({ positions: [72], durationMs: 0 });
    });

    it('stops at maxMs even for a spring that would ring on', () => {
        const { positions, durationMs } = springTrajectory({
            from: 0,
            to: 100,
            stiffness: 900,
            damping: 1,
            maxMs: 200,
        });

        expect(durationMs).toBeLessThanOrEqual(200 + SPRING_FRAME_MS);
        expect(positions[positions.length - 1]).toBe(100);
    });
});

describe('sampleTrajectory', () => {
    const trajectory = { positions: [0, 10, 30], durationMs: 100 };

    it('interpolates between frames', () => {
        expect(sampleTrajectory(trajectory, 25)).toBe(5);
        expect(sampleTrajectory(trajectory, 75)).toBe(20);
    });

    it('clamps before the start and after the end', () => {
        expect(sampleTrajectory(trajectory, -5)).toBe(0);
        expect(sampleTrajectory(trajectory, 500)).toBe(30);
        expect(sampleTrajectory({ positions: [7], durationMs: 0 }, 10)).toBe(7);
    });
});
