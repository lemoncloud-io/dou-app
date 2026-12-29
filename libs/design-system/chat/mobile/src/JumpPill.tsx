import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';
import { MOTION_DURATION_MS, MOTION_EASING, usePresence } from '@chatic/design-system-patterns-mobile';

import { IconAtSign, IconJumpArrow } from '@chatic/design-system-assets/icons';

export type JumpPillVariant = 'mention' | 'latest';

export interface JumpPillProps {
    variant: JumpPillVariant;
    label: string;
    onClick: () => void;
    shown?: boolean;
    className?: string;
}

const RESTING: Keyframe = { opacity: 1, transform: 'none' };
const AWAY: Keyframe = { opacity: 0, transform: 'translateY(8px) scale(0.95)' };

export const JumpPill = ({ shown = true, ...props }: JumpPillProps) => {
    const kept = React.useRef(props);
    if (shown) kept.current = props;
    const { variant, label, onClick, className } = kept.current;
    const { mounted, exiting, ref } = usePresence<HTMLButtonElement>(shown, {
        appear: true,
        enter: [AWAY, RESTING],
        exit: [RESTING, AWAY],
        duration: MOTION_DURATION_MS.base,
        easing: MOTION_EASING.emphasized,
    });
    if (!mounted) return null;
    const isMention = variant === 'mention';
    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            aria-hidden={exiting || undefined}
            inert={exiting || undefined}
            className={cn(
                'inline-flex items-center gap-1.5 rounded-[20px] py-2 pl-3 pr-3.5 text-[13px] font-bold leading-4 tracking-[-0.26px] transition-transform active:scale-95',
                isMention
                    ? 'border border-point-orange bg-background text-point-orange shadow-[0_4px_12px_0_rgba(0,0,0,0.12)]'
                    : 'bg-chip-ink text-brand-foreground shadow-[0_4px_12px_0_rgba(0,0,0,0.15)]',
                className
            )}
        >
            {isMention && <IconAtSign size={16} strokeWidth={2} aria-hidden />}
            <span className="whitespace-nowrap">{label}</span>
            <IconJumpArrow className={cn(!isMention && 'rotate-180')} />
        </button>
    );
};
