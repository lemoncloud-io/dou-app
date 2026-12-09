import { cn } from '@chatic/design-system-primitives';

export interface ShareBarProps {
    value: number;
    max: number;
    label: string;
    className?: string;
}

export const ShareBar = ({ value, max, label, className }: ShareBarProps) => {
    const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
    return (
        <div
            role="meter"
            aria-label={label}
            aria-valuenow={value}
            aria-valuemin={0}
            aria-valuemax={max}
            className={cn('h-1.5 w-full overflow-hidden rounded-full bg-control-idle', className)}
        >
            <div
                data-testid="share-fill"
                className="h-full rounded-full bg-point-blue"
                style={{ width: `${ratio * 100}%` }}
            />
        </div>
    );
};
