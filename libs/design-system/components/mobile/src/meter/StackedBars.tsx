import { cn } from '@chatic/design-system-primitives';

import { ChartLegend, type ChartLegendItem } from './ChartLegend';

export interface StackedBarSegment {
    key: string;
    value: number;
    className: string;
}

export interface StackedBar {
    key: string;
    label: string;
    segments: StackedBarSegment[];
}

export interface StackedBarsProps {
    bars: StackedBar[];
    legend?: ChartLegendItem[];
    label: string;
    selectedKey?: string;
    onSelect?: (key: string) => void;
    axis?: [string, string, string];
    barLabels?: string[];
    maxLabel?: string;
    className?: string;
}

const sumOf = (bar: StackedBar): number => bar.segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);

export const StackedBars = ({
    bars,
    legend,
    barLabels,
    label,
    selectedKey,
    onSelect,
    axis,
    maxLabel,
    className,
}: StackedBarsProps) => {
    const max = Math.max(...bars.map(sumOf), 0);
    return (
        <div className={cn('flex flex-col gap-1', className)}>
            {maxLabel && <span className="text-[11px] leading-4 text-placeholder">{maxLabel}</span>}
            <div role="group" aria-label={label} className="flex h-28 items-end gap-[2px] border-b border-control-idle">
                {bars.map(bar => {
                    const total = sumOf(bar);
                    const selected = bar.key === selectedKey;
                    return (
                        <button
                            key={bar.key}
                            type="button"
                            aria-label={bar.label}
                            aria-pressed={selected}
                            disabled={!total}
                            onClick={() => onSelect?.(bar.key)}
                            className={cn(
                                'flex h-full min-w-0 flex-1 flex-col-reverse rounded-t-[2px]',
                                selected && 'bg-control-idle/60'
                            )}
                        >
                            {max > 0 &&
                                bar.segments.map(s => (
                                    <span
                                        key={s.key}
                                        className={cn('block w-full', s.className)}
                                        style={{ height: `${(Math.max(s.value, 0) / max) * 100}%` }}
                                    />
                                ))}
                        </button>
                    );
                })}
            </div>
            {barLabels && (
                <div className="flex gap-[2px] text-[11px] leading-4 text-placeholder">
                    {barLabels.map((text, i) => (
                        <span
                            key={i}
                            className={cn(
                                'min-w-0 flex-1 whitespace-nowrap text-center',
                                bars[i]?.key === selectedKey && 'font-semibold text-foreground'
                            )}
                        >
                            {text}
                        </span>
                    ))}
                </div>
            )}
            {axis && (
                <div className="flex justify-between text-[11px] leading-4 text-placeholder">
                    {axis.map((a, i) => (
                        <span key={i}>{a}</span>
                    ))}
                </div>
            )}
            {legend && <ChartLegend items={legend} />}
        </div>
    );
};
