import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

const VARIANT = {
    title: 'text-title font-semibold leading-[1.35] tracking-[-0.025em]',
    heading: 'text-heading font-semibold leading-[25px] tracking-[-0.09px]',
    body: 'text-body font-medium leading-[1.45] tracking-[-0.08px]',
    callout: 'text-callout leading-[1.4] tracking-[-0.075px]',
    caption: 'text-caption leading-4 tracking-[-0.065px]',
    label: 'text-footnote font-semibold leading-[18px] tracking-[0.07px]',
} as const;

export interface TextProps extends React.HTMLAttributes<HTMLElement> {
    variant?: keyof typeof VARIANT;
    as?: React.ElementType;
}

export const Text = ({ variant = 'body', as, className, children, ...props }: TextProps) => {
    const Comp = as ?? 'span';
    return (
        <Comp className={cn(VARIANT[variant], className)} {...props}>
            {children}
        </Comp>
    );
};
