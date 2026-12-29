import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

import { IconChevronRight } from '@chatic/design-system-assets/icons';

export interface MessageBubbleProps {
    variant?: 'mine' | 'other';
    children: React.ReactNode;
    onExpand?: () => void;
    expandLabel?: string;
    className?: string;
}

export const MessageBubble = ({
    variant = 'other',
    children,
    onExpand,
    expandLabel = 'View all',
    className,
}: MessageBubbleProps) => {
    const mine = variant === 'mine';
    return (
        <div
            data-variant={variant}
            className={cn(
                'group/bubble w-fit min-w-0 max-w-full px-[14px] py-2 text-body leading-[1.28] tracking-[-0.08px]',
                mine
                    ? 'rounded-b-bubble rounded-tl-bubble bg-bubble-mine text-bubble-mine-foreground'
                    : 'rounded-b-bubble rounded-tr-bubble bg-bubble-other text-bubble-other-foreground transition-[background-color,box-shadow] duration-[600ms] ease-in motion-reduce:transition-none [[data-highlight]_&]:duration-150 [[data-highlight]_&]:ease-out [[data-highlight]_&]:bg-background [[data-highlight]_&]:ring-1 [[data-highlight]_&]:ring-inset [[data-highlight]_&]:ring-primary',
                className
            )}
        >
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</span>
            {onExpand && (
                <button
                    type="button"
                    onClick={onExpand}
                    className={cn(
                        'mt-2 flex items-center gap-0.5 text-footnote font-medium',
                        mine ? 'text-bubble-mine-foreground/80' : 'text-muted-foreground'
                    )}
                >
                    {expandLabel}
                    <IconChevronRight className="size-4" />
                </button>
            )}
        </div>
    );
};
