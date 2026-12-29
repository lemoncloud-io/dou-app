import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

import { IconChevronRight } from '@chatic/design-system-assets/icons';
import { Button } from '@chatic/design-system-components-mobile';

export interface StatusBannerProps {
    icon: React.ReactNode;
    title: string;
    description: React.ReactNode;
    tone?: 'info' | 'danger';
    chip?: string;
    onClick?: () => void;
    action?: { label: string; onClick: () => void };
    className?: string;
}

export const StatusBanner = ({
    icon,
    title,
    description,
    tone = 'info',
    chip,
    onClick,
    action,
    className,
}: StatusBannerProps) => {
    const rootClassName = cn(
        'flex w-full flex-col gap-3 rounded-2xl bg-card px-4 py-5 text-left',
        'shadow-raised dark:border dark:border-border dark:shadow-none',
        onClick && !action && 'active:bg-muted/50',
        className
    );

    const titleRowClassName = 'flex w-full items-center gap-2 text-left';
    const titleRow = (
        <>
            <span className="flex size-6 shrink-0 items-center justify-center">{icon}</span>
            <span className="min-w-0 flex-1 text-body font-semibold leading-[1.44] tracking-[-0.08px] text-brand-glyph dark:text-foreground">
                {title}
            </span>
            {onClick && <IconChevronRight aria-hidden className="size-6 shrink-0 text-muted-foreground" />}
        </>
    );

    const content = (
        <>
            {action && onClick ? (
                <button type="button" onClick={onClick} className={cn(titleRowClassName, 'active:opacity-70')}>
                    {titleRow}
                </button>
            ) : (
                <span className={titleRowClassName}>{titleRow}</span>
            )}
            <span
                className={cn(
                    'block text-footnote font-medium leading-[1.5] tracking-[-0.07px]',
                    tone === 'danger' ? 'text-destructive' : 'text-link'
                )}
            >
                {description}
            </span>
            {chip && (
                <span className="self-start rounded-full border border-border-strong px-3 py-1.5 text-footnote font-medium leading-[1.4] tracking-[-0.07px] text-foreground">
                    {chip}
                </span>
            )}
            {action && (
                <Button
                    tone="black"
                    size="lg"
                    fullWidth
                    onClick={action.onClick}
                    trailingIcon={<IconChevronRight aria-hidden className="size-[18px] shrink-0" />}
                    className="justify-between pr-5 active:opacity-80"
                >
                    {action.label}
                </Button>
            )}
        </>
    );

    if (onClick && !action) {
        return (
            <button type="button" onClick={onClick} className={rootClassName}>
                {content}
            </button>
        );
    }

    return <section className={rootClassName}>{content}</section>;
};
