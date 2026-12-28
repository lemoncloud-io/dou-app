import { MOTION_DURATION_MS, MOTION_EASING, prefersReducedMotion } from '@chatic/design-system-patterns-mobile';

import type { PermissionKind } from './permissionDecision';

const { base, slow } = MOTION_DURATION_MS;
const { standard, emphasized, spring } = MOTION_EASING;

export const GUIDE_STAGGER_MS = 40;
const RISE_START_MS = 20;
const ART_START_MS = 380;
const STEP_SWITCH_ON_MS = 1280;
const STEP_SWITCH_OFF_MS = 1980;
const STEP_SWITCH_MS = STEP_SWITCH_OFF_MS + base - STEP_SWITCH_ON_MS;

export interface GuideAnimation {
    part: string;
    delay: number;
    duration: number;
    easing: string;
    frames: Keyframe[];
    stagger?: number;
    fill?: FillMode;
}

const rise = (part: string, order: number): GuideAnimation => ({
    part,
    delay: RISE_START_MS + order * GUIDE_STAGGER_MS,
    duration: base,
    easing: emphasized,
    frames: [
        { opacity: 0, transform: 'translateY(12px)' },
        { opacity: 1, transform: 'none' },
    ],
});

const ART: Record<PermissionKind, readonly GuideAnimation[]> = {
    CAMERA: [
        {
            part: 'viewfinder',
            delay: ART_START_MS,
            duration: base,
            easing: emphasized,
            frames: [{ transform: 'scale(0.92)' }, { transform: 'none' }],
        },
        {
            part: 'shutter',
            delay: ART_START_MS + 350,
            duration: base,
            easing: standard,
            frames: [{ transform: 'none' }, { transform: 'scale(0.82)' }, { transform: 'none' }],
        },
        {
            part: 'flash',
            delay: ART_START_MS + 460,
            duration: slow,
            easing: standard,
            fill: 'none',
            frames: [{ opacity: 0.9 }, { opacity: 0 }],
        },
    ],
    PHOTO_LIBRARY: [
        {
            part: 'tile',
            delay: ART_START_MS,
            duration: base,
            easing: emphasized,
            stagger: GUIDE_STAGGER_MS,
            frames: [
                { opacity: 0, transform: 'scale(0.9)' },
                { opacity: 1, transform: 'none' },
            ],
        },
        {
            part: 'pick',
            delay: ART_START_MS + 450,
            duration: base,
            easing: spring,
            stagger: 260,
            frames: [{ transform: 'scale(0)' }, { transform: 'none' }],
        },
    ],
    MICROPHONE: [
        {
            part: 'bar',
            delay: ART_START_MS,
            duration: base,
            easing: emphasized,
            stagger: 70,
            frames: [{ transform: 'scaleY(0.14)' }, { transform: 'none' }],
        },
    ],
    NOTIFICATIONS: [
        {
            part: 'card',
            delay: ART_START_MS + 50,
            duration: slow,
            easing: emphasized,
            frames: [
                { opacity: 0, transform: 'translateY(-56px)' },
                { opacity: 1, transform: 'none' },
            ],
        },
    ],
    CONTACTS: [
        {
            part: 'person',
            delay: ART_START_MS,
            duration: base,
            easing: emphasized,
            stagger: GUIDE_STAGGER_MS * 2,
            frames: [
                { opacity: 0, transform: 'translateY(12px)' },
                { opacity: 1, transform: 'none' },
            ],
        },
        {
            part: 'pick',
            delay: ART_START_MS + 450,
            duration: base,
            easing: spring,
            stagger: 260,
            frames: [{ transform: 'scale(0)' }, { transform: 'none' }],
        },
    ],
};

const onAndOff = (part: string, off: Keyframe, on: Keyframe): GuideAnimation => ({
    part,
    delay: STEP_SWITCH_ON_MS,
    duration: STEP_SWITCH_MS,
    easing: 'linear',
    frames: [
        { ...off, offset: 0, easing: standard },
        { ...on, offset: base / STEP_SWITCH_MS, easing: 'linear' },
        { ...on, offset: 1 - base / STEP_SWITCH_MS, easing: standard },
        { ...off, offset: 1 },
    ],
});

const SWITCH: readonly GuideAnimation[] = [
    onAndOff('switch-fill', { opacity: 0 }, { opacity: 1 }),
    onAndOff('switch-thumb', { transform: 'none' }, { transform: 'translateX(17px)' }),
];

export const guideAnimations = (kind: PermissionKind): readonly GuideAnimation[] => [
    rise('art', 0),
    rise('title', 1),
    rise('steps', 2),
    ...ART[kind],
    ...SWITCH,
];

export const artworkEndsAt = (kind: PermissionKind, count: (part: string) => number): number =>
    Math.max(
        ...ART[kind].map(
            ({ part, delay, duration, stagger = 0 }) => delay - ART_START_MS + duration + stagger * (count(part) - 1)
        )
    );

export const playGuide = (root: HTMLElement, kind: PermissionKind): (() => void) => {
    if (prefersReducedMotion()) return () => undefined;
    const running = guideAnimations(kind).flatMap(
        ({ part, delay, duration, easing, frames, stagger = 0, fill = 'backwards' }) =>
            Array.from(root.querySelectorAll<HTMLElement>(`[data-guide-part="${part}"]`))
                .filter(element => typeof element.animate === 'function')
                .map((element, at) => element.animate(frames, { delay: delay + at * stagger, duration, easing, fill }))
    );
    return () => running.forEach(animation => animation.cancel());
};
