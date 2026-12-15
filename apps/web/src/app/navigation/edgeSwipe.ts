export const EDGE_SWIPE_START_WIDTH = 24;
export const EDGE_SWIPE_SLOP = 10;
export const EDGE_SWIPE_COMMIT_FRACTION = 0.35;
export const EDGE_SWIPE_FLICK_VELOCITY = 0.45;
export const EDGE_SWIPE_FLICK_MIN_DISTANCE = 40;
export const EDGE_SWIPE_SETTLE_MS = 220;
export const EDGE_SWIPE_FULL_DURATION_MS = 350;
export const EDGE_SWIPE_MIN_DURATION_MS = 160;

export type EdgeSwipeIntent = 'pending' | 'engage' | 'abandon';

export const startsAtEdge = (clientX: number): boolean => clientX <= EDGE_SWIPE_START_WIDTH;

export const readIntent = (dx: number, dy: number): EdgeSwipeIntent => {
    if (Math.abs(dy) > EDGE_SWIPE_SLOP && Math.abs(dy) >= Math.abs(dx)) return 'abandon';
    if (dx < -EDGE_SWIPE_SLOP) return 'abandon';
    if (dx > EDGE_SWIPE_SLOP && dx > Math.abs(dy)) return 'engage';
    return 'pending';
};

export const dragOffset = (dx: number, width: number): number => Math.min(Math.max(dx, 0), width);

export const shouldCommit = (offset: number, velocity: number, width: number): boolean => {
    if (velocity < 0) return offset >= width * 0.5;
    if (offset >= width * EDGE_SWIPE_COMMIT_FRACTION) return true;
    return velocity >= EDGE_SWIPE_FLICK_VELOCITY && offset >= EDGE_SWIPE_FLICK_MIN_DISTANCE;
};

export const remainingDuration = (offset: number, width: number): number => {
    if (width <= 0) return EDGE_SWIPE_FULL_DURATION_MS;
    const left = 1 - Math.min(Math.max(offset / width, 0), 1);
    return Math.max(EDGE_SWIPE_MIN_DURATION_MS, Math.round(EDGE_SWIPE_FULL_DURATION_MS * left));
};

export interface VelocitySample {
    readonly x: number;
    readonly t: number;
}

const VELOCITY_WINDOW_MS = 100;

export const velocityOf = (samples: readonly VelocitySample[]): number => {
    const last = samples[samples.length - 1];
    if (!last) return 0;
    const first = samples.find(sample => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
    const elapsed = last.t - first.t;
    return elapsed > 0 ? (last.x - first.x) / elapsed : 0;
};
