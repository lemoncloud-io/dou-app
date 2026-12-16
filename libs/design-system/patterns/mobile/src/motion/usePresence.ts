import * as React from 'react';

import { prefersReducedMotion } from './prefersReducedMotion';
import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';

export type PresenceKeyframes = Keyframe[] | ((element: HTMLElement) => Keyframe[]);

export interface PresenceOptions {
    enter?: PresenceKeyframes;
    exit?: PresenceKeyframes;
    duration?: number;
    easing?: string;
    appear?: boolean;
}

export interface Presence<T extends HTMLElement> {
    mounted: boolean;
    exiting: boolean;
    ref: React.RefObject<T | null>;
}

const framesFor = (frames: PresenceKeyframes, element: HTMLElement): Keyframe[] =>
    typeof frames === 'function' ? frames(element) : frames;

const canAnimate = (element: HTMLElement | null): element is HTMLElement =>
    !!element && typeof element.animate === 'function' && !prefersReducedMotion();

export const usePresence = <T extends HTMLElement>(present: boolean, options: PresenceOptions = {}): Presence<T> => {
    const ref = React.useRef<T | null>(null);
    const [lingering, setLingering] = React.useState(present);
    const optionsRef = React.useRef(options);
    optionsRef.current = options;
    const running = React.useRef<Animation | null>(null);
    const initial = React.useRef(options.appear === true ? false : present);
    const last = React.useRef(initial.current);

    const stop = React.useCallback(() => {
        const animation = running.current;
        running.current = null;
        if (!animation) return;
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
    }, []);

    React.useLayoutEffect(() => {
        if (last.current === present) return;
        last.current = present;
        stop();
        const element = ref.current;
        const { enter, exit, duration = MOTION_DURATION_MS.base, easing = MOTION_EASING.standard } = optionsRef.current;

        if (present) {
            setLingering(true);
            if (enter && canAnimate(element)) {
                running.current = element.animate(framesFor(enter, element), { duration, easing });
            }
            return;
        }

        if (!exit || !canAnimate(element)) {
            setLingering(false);
            return;
        }
        const animation = element.animate(framesFor(exit, element), { duration, easing, fill: 'forwards' });
        running.current = animation;
        const leave = () => {
            if (running.current !== animation) return;
            animation.onfinish = null;
            animation.oncancel = null;
            setLingering(false);
        };
        animation.onfinish = leave;
        animation.oncancel = leave;
    }, [present, stop]);

    React.useLayoutEffect(
        () => () => {
            stop();
            last.current = initial.current;
        },
        [stop]
    );

    return { mounted: present || lingering, exiting: !present && lingering, ref };
};
