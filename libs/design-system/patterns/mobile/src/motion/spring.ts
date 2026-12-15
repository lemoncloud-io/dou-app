export interface SpringOptions {
    from: number;
    to: number;
    velocity?: number;
    stiffness: number;
    damping: number;
    overshoot?: boolean;
    frameMs?: number;
    maxMs?: number;
}

export interface SpringTrajectory {
    positions: number[];
    durationMs: number;
}

const STEPS_PER_FRAME = 4;
const REST_DISTANCE = 0.3;
const REST_SPEED = 10;

export const SPRING_FRAME_MS = 1000 / 60;

export const springTrajectory = ({
    from,
    to,
    velocity = 0,
    stiffness,
    damping,
    overshoot = true,
    frameMs = SPRING_FRAME_MS,
    maxMs = 800,
}: SpringOptions): SpringTrajectory => {
    if (from === to && velocity === 0) return { positions: [to], durationMs: 0 };
    const step = frameMs / 1000 / STEPS_PER_FRAME;
    const side = Math.sign(from - to);
    const positions = [from];
    let position = from;
    let speed = velocity * 1000;
    const frames = Math.max(1, Math.ceil(maxMs / frameMs));
    for (let frame = 1; frame <= frames; frame += 1) {
        for (let sub = 0; sub < STEPS_PER_FRAME; sub += 1) {
            speed += (-stiffness * (position - to) - damping * speed) * step;
            position += speed * step;
            if (!overshoot && side !== 0 && Math.sign(position - to) === -side) {
                position = to;
                speed = 0;
            }
        }
        const settled = Math.abs(position - to) < REST_DISTANCE && Math.abs(speed) < REST_SPEED;
        if (settled || frame === frames) {
            positions.push(to);
            break;
        }
        positions.push(position);
    }
    return { positions, durationMs: (positions.length - 1) * frameMs };
};

export const sampleTrajectory = ({ positions, durationMs }: SpringTrajectory, elapsedMs: number): number => {
    if (positions.length === 0) return 0;
    if (durationMs <= 0 || elapsedMs >= durationMs) return positions[positions.length - 1];
    if (elapsedMs <= 0) return positions[0];
    const exact = (elapsedMs / durationMs) * (positions.length - 1);
    const index = Math.floor(exact);
    const fraction = exact - index;
    return positions[index] + (positions[index + 1] - positions[index]) * fraction;
};
