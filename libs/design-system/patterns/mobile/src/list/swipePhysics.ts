export type SwipeSide = 'leading' | 'trailing';

export const SWIPE_ACTION_WIDTH = 72;
export const SWIPE_RUBBER_LIMIT = 48;
export const SWIPE_RUBBER_COEFFICIENT = 0.55;
export const SWIPE_OPEN_RATIO = 0.5;
export const SWIPE_FLICK_VELOCITY = 0.45;
export const SWIPE_PROJECTION_MS = 120;
export const SWIPE_REVEAL_STAGGER = 0.18;
export const SWIPE_SPRING = { stiffness: 420, damping: 36 } as const;

const VELOCITY_WINDOW_MS = 100;
const VELOCITY_STALE_MS = 60;
const VELOCITY_MIN_SPAN_MS = 10;
const REVEAL_MIN_SCALE = 0.55;

export interface SwipeSample {
    time: number;
    x: number;
}

const rubberBand = (overflow: number): number =>
    (1 - 1 / ((overflow * SWIPE_RUBBER_COEFFICIENT) / SWIPE_RUBBER_LIMIT + 1)) * SWIPE_RUBBER_LIMIT;

export const resolveSwipeOffset = (raw: number, leadingWidth: number, trailingWidth: number): number => {
    const width = raw > 0 ? leadingWidth : trailingWidth;
    if (width === 0) return 0;
    const distance = Math.abs(raw);
    const resolved = distance <= width ? distance : width + rubberBand(distance - width);
    return raw > 0 ? resolved : -resolved;
};

export const resolveSwipeRelease = (
    offset: number,
    leadingWidth: number,
    trailingWidth: number,
    velocity = 0
): SwipeSide | null => {
    const direction = Math.sign(offset);
    if (direction === 0) return null;
    const side: SwipeSide = direction > 0 ? 'leading' : 'trailing';
    const width = direction > 0 ? leadingWidth : trailingWidth;
    if (width === 0) return null;
    if (Math.abs(velocity) >= SWIPE_FLICK_VELOCITY) return Math.sign(velocity) === direction ? side : null;
    const projected = (offset + velocity * SWIPE_PROJECTION_MS) * direction;
    return projected >= width * SWIPE_OPEN_RATIO ? side : null;
};

export const trackSwipeSample = (samples: SwipeSample[], sample: SwipeSample): SwipeSample[] => {
    const kept = samples.filter(previous => sample.time - previous.time <= VELOCITY_WINDOW_MS);
    kept.push(sample);
    return kept;
};

export const swipeVelocity = (samples: readonly SwipeSample[], now: number): number => {
    if (samples.length < 2) return 0;
    const first = samples[0];
    const last = samples[samples.length - 1];
    if (now - last.time > VELOCITY_STALE_MS) return 0;
    const elapsed = last.time - first.time;
    return elapsed >= VELOCITY_MIN_SPAN_MS ? (last.x - first.x) / elapsed : 0;
};

export interface SwipeRevealFrame {
    shift: number;
    scale: number;
    opacity: number;
}

export const swipeRevealFrame = (
    exposed: number,
    count: number,
    fromEdge: number,
    reducedMotion = false
): SwipeRevealFrame => {
    if (count === 0) return { shift: 0, scale: 1, opacity: 0 };
    const visible = Math.max(0, exposed);
    const progress = visible / (count * SWIPE_ACTION_WIDTH);
    const stagger = Math.min(SWIPE_REVEAL_STAGGER, 0.9 / Math.max(count - 1, 1));
    const span = 1 - (count - 1) * stagger;
    const local = Math.min(1, Math.max(0, (progress - fromEdge * stagger) / span));
    const eased = 1 - (1 - local) ** 3;
    const slot = visible / count;
    return {
        shift: slot * (fromEdge + 0.5) - SWIPE_ACTION_WIDTH / 2,
        scale: reducedMotion ? 1 : REVEAL_MIN_SCALE + (1 - REVEAL_MIN_SCALE) * eased,
        opacity: reducedMotion ? Math.min(1, local * 1.6) : eased,
    };
};
