import { useLayoutEffect, useRef } from 'react';

import { UnreadBadge } from '@chatic/design-system-components-mobile';
import {
    MOTION_DURATION_MS,
    MOTION_EASING,
    prefersReducedMotion,
    usePresence,
} from '@chatic/design-system-patterns-mobile';

const POP_SCALE = 1.2;

export const ChannelUnreadBadge = ({ count, animate }: { count: number; animate: boolean }) => {
    const lastShown = useRef(count);

    const { mounted, ref } = usePresence<HTMLSpanElement>(count > 0, {
        enter: animate
            ? [
                  { transform: 'scale(0)', opacity: 0, easing: MOTION_EASING.spring },
                  { transform: 'scale(1)', opacity: 1 },
              ]
            : undefined,
        exit: animate
            ? [
                  { transform: 'scale(1)', opacity: 1 },
                  { transform: 'scale(0)', opacity: 0 },
              ]
            : undefined,
        duration: MOTION_DURATION_MS.base,
        easing: MOTION_EASING.standard,
    });

    useLayoutEffect(() => {
        const before = lastShown.current;
        if (count > 0) lastShown.current = count;
        const element = ref.current;
        if (!animate || before <= 0 || count <= before || !element) return;
        if (typeof element.animate !== 'function' || prefersReducedMotion()) return;
        if (element.getAnimations?.().some(animation => animation.playState === 'running')) return;
        element.animate([{ transform: 'scale(1)' }, { transform: `scale(${POP_SCALE})` }, { transform: 'scale(1)' }], {
            duration: MOTION_DURATION_MS.base,
            easing: MOTION_EASING.spring,
        });
    }, [count, animate, ref]);

    if (!mounted) return null;
    return (
        <span ref={ref} data-unread-badge className="inline-flex">
            <UnreadBadge count={count > 0 ? count : lastShown.current} variant="pill" />
        </span>
    );
};
