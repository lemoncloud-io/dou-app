import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

const SOLID = {
    default: 'bg-muted text-foreground',
    accent: 'bg-primary text-primary-foreground',
    muted: 'bg-muted text-muted-foreground',
    dark: 'bg-foreground text-background',
} as const;

const OUTLINE = {
    default: 'border-border',
    accent: 'border-main-accent',
    muted: 'border-border',
    dark: 'border-border',
} as const;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
    variant?: 'solid' | 'outline';
    tone?: keyof typeof SOLID;
    icon?: React.ReactNode;
}

export const Badge = ({ variant = 'solid', tone = 'default', icon, className, children, ...props }: BadgeProps) => {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full font-semibold',
                variant === 'outline' ? cn('border text-foreground', OUTLINE[tone]) : SOLID[tone],
                className
            )}
            {...props}
        >
            {icon}
            {children}
        </span>
    );
};
