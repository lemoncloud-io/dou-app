import * as React from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';
import { usePresence } from './usePresence';

export const COLLAPSE_SLIDE_PX = 8;

export interface CollapsePresenceProps {
    show: boolean;
    ready?: boolean;
    className?: string;
    children: React.ReactNode;
}

const siblingGap = (element: HTMLElement): number => {
    const parent = element.parentElement;
    if (!parent || typeof window === 'undefined') return 0;
    const style = window.getComputedStyle(parent);
    const stacked =
        style.display.includes('grid') || (style.display.includes('flex') && style.flexDirection.startsWith('column'));
    if (!stacked) return 0;
    const gap = Number.parseFloat(style.rowGap);
    return Number.isFinite(gap) ? gap : 0;
};

const frames = (element: HTMLElement): { open: Keyframe; closed: Keyframe } => {
    const gap = siblingGap(element);
    const side = element.nextElementSibling ? 'marginBottom' : 'marginTop';
    const height = `${element.scrollHeight}px`;
    return {
        open: { height, opacity: 1, transform: 'none', overflow: 'hidden', [side]: '0px' },
        closed: {
            height: '0px',
            opacity: 0,
            transform: `translateY(-${COLLAPSE_SLIDE_PX}px)`,
            overflow: 'hidden',
            [side]: `-${gap}px`,
        },
    };
};

const enter = (element: HTMLElement): Keyframe[] => {
    const { open, closed } = frames(element);
    return [closed, open];
};

const exit = (element: HTMLElement): Keyframe[] => {
    const { open, closed } = frames(element);
    return [open, closed];
};

const Collapse = ({ show, className, children }: Omit<CollapsePresenceProps, 'ready'>) => {
    const { mounted, exiting, ref } = usePresence<HTMLDivElement>(show, {
        enter,
        exit,
        duration: MOTION_DURATION_MS.base,
        easing: MOTION_EASING.emphasized,
    });
    if (!mounted) return null;
    return (
        <div
            ref={ref}
            className={className}
            data-collapse-presence={exiting ? 'exiting' : 'shown'}
            aria-hidden={exiting || undefined}
            inert={exiting || undefined}
        >
            {children}
        </div>
    );
};

export const CollapsePresence = ({ show, ready = true, className, children }: CollapsePresenceProps) => {
    const settled = React.useRef<boolean | null>(null);
    const kept = React.useRef(children);
    if (ready) settled.current = show;
    if (ready && show) kept.current = children;
    if (settled.current === null) return null;
    return (
        <Collapse show={settled.current} className={className}>
            {kept.current}
        </Collapse>
    );
};
