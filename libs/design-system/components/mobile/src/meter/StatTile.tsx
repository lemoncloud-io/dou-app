import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

export interface StatTileProps {
    label: string;
    value: React.ReactNode;
    note?: React.ReactNode;
    className?: string;
}

export const StatTile = ({ label, value, note, className }: StatTileProps) => (
    <div className={cn('flex min-w-0 flex-col gap-0.5 rounded-xl bg-control-surface px-3 py-2.5', className)}>
        <span className="truncate text-[12px] leading-4 text-description">{label}</span>
        <span className="truncate text-[18px] font-semibold leading-6 tracking-[-0.09px] text-foreground tabular-nums">
            {value}
        </span>
        {note && <span className="truncate text-[11px] leading-4 text-placeholder">{note}</span>}
    </div>
);
