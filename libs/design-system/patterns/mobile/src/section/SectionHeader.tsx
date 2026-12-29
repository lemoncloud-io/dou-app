import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface SectionHeaderProps {
    title: string;
    count?: number;
    actions?: React.ReactNode;
    onClick?: () => void;
    expanded?: boolean;
    className?: string;
}

export const SectionHeader = ({ title, count, actions, onClick, expanded, className }: SectionHeaderProps) => {
    const heading = (
        <>
            <span className="text-heading font-semibold leading-[25px] tracking-[-0.09px] text-foreground">
                {title}
            </span>
            {count != null && (
                <span className="text-heading font-semibold leading-[25px] text-foreground">{count}</span>
            )}
        </>
    );
    return (
        <div className={cn('flex h-11 w-full items-center justify-between', !onClick && 'px-4', className)}>
            {onClick ? (
                <button
                    type="button"
                    onClick={onClick}
                    aria-expanded={expanded}
                    aria-label={count != null ? `${title} ${count}` : undefined}
                    className={cn(
                        'flex flex-1 cursor-pointer items-center gap-1 self-stretch pl-4 text-left',
                        !actions && 'pr-4'
                    )}
                >
                    {heading}
                </button>
            ) : (
                <div className="flex items-center gap-1">{heading}</div>
            )}
            {actions && <div className={cn('flex items-center gap-3', onClick && 'pr-4')}>{actions}</div>}
        </div>
    );
};
