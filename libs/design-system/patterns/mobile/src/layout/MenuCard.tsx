import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface MenuCardProps {
    title?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}

export const MenuCard = ({ title, children, className }: MenuCardProps) => {
    return (
        <div
            className={cn(
                'shrink-0',
                'overflow-hidden rounded-bubble bg-card px-0.5 py-2 shadow-float dark:border dark:border-border dark:shadow-none',
                className
            )}
        >
            {title && (
                <div className="py-2 pl-4 pr-3 text-footnote leading-[1.4] tracking-[-0.07px] text-muted-foreground">
                    {title}
                </div>
            )}
            {children}
        </div>
    );
};
