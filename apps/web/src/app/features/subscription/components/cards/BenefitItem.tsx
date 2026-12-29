import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface BenefitItemProps {
    icon?: React.ReactNode;
    title: string;
    description?: string;
    className?: string;
}

export const BenefitItem = ({ icon, title, description, className }: BenefitItemProps) => {
    return (
        <div className={cn('flex w-full flex-col gap-0.5 px-4', className)}>
            <div className="flex items-center gap-1">
                {icon && <span className="flex size-8 shrink-0 items-center justify-center">{icon}</span>}
                <span className="text-body font-semibold leading-[23px] tracking-[-0.08px] text-foreground">
                    {title}
                </span>
            </div>
            {description && (
                <p className="pl-1.5 text-footnote leading-6 tracking-[-0.07px] text-muted-foreground">{description}</p>
            )}
        </div>
    );
};
