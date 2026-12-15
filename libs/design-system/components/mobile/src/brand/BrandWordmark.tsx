import { cn } from '@chatic/design-system-primitives';

import { IconDouWordmark } from '@chatic/design-system-assets/icons';

export interface BrandWordmarkProps {
    height?: number;
    decorative?: boolean;
    className?: string;
}

export const BrandWordmark = ({ height = 25, decorative = false, className }: BrandWordmarkProps) => (
    <span
        {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'DoU' })}
        className={cn('inline-flex shrink-0 text-brand-glyph', className)}
        style={{ height }}
    >
        <IconDouWordmark size={height} />
    </span>
);
