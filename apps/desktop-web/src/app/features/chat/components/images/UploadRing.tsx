import { cn } from '@chatic/design-system-primitives';

import { ImageSpinner } from './ImageSpinner';

const RING_RADIUS = 14;
const LENGTH = 2 * Math.PI * RING_RADIUS;

interface UploadRingProps {
    ratio: number | undefined;
    tone?: 'overlay' | 'plain';
    className?: string;
}

export const UploadRing = ({ ratio, tone = 'plain', className }: UploadRingProps) => {
    const onOverlay = tone === 'overlay';
    if (ratio === undefined) {
        return (
            <ImageSpinner
                className={cn(!onOverlay && 'border-2 border-foreground/15 border-t-muted-foreground', className)}
            />
        );
    }
    return (
        <svg viewBox="0 0 32 32" aria-hidden data-upload-ring="" className={cn('-rotate-90', className)}>
            <circle
                cx="16"
                cy="16"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="3"
                className={onOverlay ? 'stroke-on-overlay/35' : 'stroke-foreground/15'}
            />
            <circle
                cx="16"
                cy="16"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={LENGTH}
                strokeDashoffset={LENGTH * (1 - ratio)}
                className={cn(
                    'transition-[stroke-dashoffset] duration-200 motion-reduce:transition-none',
                    onOverlay ? 'stroke-on-overlay' : 'stroke-foreground'
                )}
            />
        </svg>
    );
};
