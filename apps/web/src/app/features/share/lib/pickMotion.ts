import { MOTION_DURATION_MS, MOTION_EASING, prefersReducedMotion } from '@chatic/design-system-patterns-mobile';

const canAnimate = (element: Element | null | undefined): element is HTMLElement =>
    !!element && typeof (element as HTMLElement).animate === 'function';

const SHAKE_OFFSET_PX = 6;

export const popCheck = (element: Element | null | undefined): void => {
    if (!canAnimate(element)) return;
    if (prefersReducedMotion()) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
        });
        return;
    }
    element.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1)' }], {
        duration: MOTION_DURATION_MS.fast,
        easing: MOTION_EASING.spring,
    });
};

export const shakeRow = (element: Element | null | undefined): void => {
    if (!canAnimate(element) || prefersReducedMotion()) return;
    element.animate(
        [
            { transform: 'translateX(0)' },
            { transform: `translateX(-${SHAKE_OFFSET_PX}px)` },
            { transform: `translateX(${SHAKE_OFFSET_PX}px)` },
            { transform: `translateX(-${SHAKE_OFFSET_PX / 2}px)` },
            { transform: 'translateX(0)' },
        ],
        { duration: MOTION_DURATION_MS.fast, easing: MOTION_EASING.standard }
    );
};

export const enterChip = (element: Element | null | undefined): void => {
    if (!canAnimate(element)) return;
    const reduced = prefersReducedMotion();
    element.animate(
        reduced
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                  { opacity: 0, transform: 'scale(0.6)' },
                  { opacity: 1, transform: 'scale(1)' },
              ],
        { duration: MOTION_DURATION_MS.fast, easing: reduced ? MOTION_EASING.standard : MOTION_EASING.spring }
    );
};
