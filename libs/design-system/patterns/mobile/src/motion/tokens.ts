export const MOTION_DURATION_MS = {
    fast: 150,
    base: 220,
    slow: 320,
} as const;

export const MOTION_EASING = {
    standard: 'cubic-bezier(0, 0, 0.2, 1)',
    emphasized: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    sheet: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;

export type MotionDuration = keyof typeof MOTION_DURATION_MS;

export type MotionEasing = keyof typeof MOTION_EASING;
