import { useLayoutEffect, useRef, type RefObject } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING, prefersReducedMotion } from '@chatic/design-system-patterns-mobile';

import { heightGivenUpBy } from './useNewestRowHeight';
import { isPageVisible } from './useRoomMotion';

const CLIP_BELOW = 'inset(-100vh -100vw 0)';

export const useStackIn = (
    rowRef: RefObject<HTMLElement | null>,
    contentRef: RefObject<HTMLElement | null>,
    enabled: boolean
): void => {
    const enabledAtMount = useRef(enabled);

    useLayoutEffect(() => {
        const row = rowRef.current;
        const content = contentRef.current;
        if (!enabledAtMount.current || !row || !content || typeof row.animate !== 'function') return;
        if (prefersReducedMotion() || !isPageVisible()) return;

        const gap = row.parentElement ? parseFloat(getComputedStyle(row.parentElement).rowGap) || 0 : 0;

        row.style.display = 'grid';
        row.style.gridTemplateColumns = 'minmax(0, 1fr)';
        content.style.minHeight = '0';
        content.style.clipPath = CLIP_BELOW;
        const animation = row.animate(
            [
                {
                    gridTemplateRows: '0fr',
                    marginTop: `${heightGivenUpBy(row.nextElementSibling) - gap}px`,
                    opacity: 0,
                },
                { gridTemplateRows: '1fr', marginTop: '0px', opacity: 1 },
            ],
            { duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.emphasized }
        );
        const release = () => {
            row.style.display = '';
            row.style.gridTemplateColumns = '';
            content.style.minHeight = '';
            content.style.clipPath = '';
        };
        animation.onfinish = release;
        animation.oncancel = release;

        return () => {
            animation.onfinish = null;
            animation.oncancel = null;
            animation.cancel();
            release();
        };
    }, []);
};
