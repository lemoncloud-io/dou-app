import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '@chatic/design-system-primitives';

interface InviteCardProps extends HTMLAttributes<HTMLDivElement> {
    children: ReactNode;
}

export const InviteCard = ({ children, className, ...props }: InviteCardProps) => (
    <div
        className={cn(
            'flex flex-col items-center gap-4 rounded-[24px] border border-card/60 bg-card/45 px-4 py-6 dark:border-foreground/10 dark:bg-foreground/10',
            className
        )}
        {...props}
    >
        {children}
    </div>
);
