import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface AttachActionTileProps {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    offLabel?: string;
    className?: string;
}

export const AttachActionTile = ({
    icon,
    label,
    onClick,
    disabled = false,
    offLabel,
    className,
}: AttachActionTileProps) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={offLabel ? `${label}, ${offLabel}` : undefined}
        data-off={offLabel ? '' : undefined}
        className={cn(
            'flex w-[88px] flex-col items-center gap-3 px-3 py-2 transition-transform duration-fast ease-standard active:scale-95 disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100',
            className
        )}
    >
        <span className="relative flex size-[54px] items-center justify-center rounded-full bg-control-surface">
            <span
                className={cn(
                    'flex transition-[opacity,filter] motion-reduce:transition-none',
                    offLabel && 'opacity-40 grayscale'
                )}
            >
                {icon}
            </span>
            {offLabel && (
                <span className="absolute -right-2 -top-1.5 rounded-full bg-foreground px-1.5 text-micro font-semibold leading-[18px] text-background">
                    {offLabel}
                </span>
            )}
        </span>
        <span className="w-full truncate text-center text-callout font-medium leading-[1.294] tracking-[-0.075px] text-foreground">
            {label}
        </span>
    </button>
);
