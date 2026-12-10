import { cn } from '@chatic/design-system-primitives';

export interface ChartLegendItem {
    key: string;
    label: string;
    className: string;
}

export interface ChartLegendProps {
    items: ChartLegendItem[];
    className?: string;
}

export const ChartLegend = ({ items, className }: ChartLegendProps) => (
    <div className={cn('flex flex-wrap gap-x-3 gap-y-1', className)}>
        {items.map(item => (
            <span key={item.key} className="flex items-center gap-1 text-[12px] leading-4 text-description">
                <span aria-hidden className={cn('inline-block size-2.5 rounded-[3px]', item.className)} />
                {item.label}
            </span>
        ))}
    </div>
);
