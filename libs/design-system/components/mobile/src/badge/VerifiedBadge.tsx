import { cn } from '@chatic/design-system-primitives';

import { IconCheck } from '@chatic/design-system-assets/icons';

export interface VerifiedBadgeProps {
    size?: number;
    label?: string;
    className?: string;
}

export const VerifiedBadge = ({ size = 18, label = 'Verified', className }: VerifiedBadgeProps) => {
    return (
        <span
            role="img"
            aria-label={label}
            className={cn(
                'inline-flex shrink-0 items-center justify-center rounded-full bg-verified text-background',
                className
            )}
            style={{ width: size, height: size }}
        >
            <IconCheck className="size-[60%]" strokeWidth={3.5} />
        </span>
    );
};
