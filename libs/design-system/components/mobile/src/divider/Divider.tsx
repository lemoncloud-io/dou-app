import { cn } from '@chatic/design-system-primitives';

export interface DividerProps {
    variant?: 'line' | 'block';
    className?: string;
}

export const Divider = ({ variant = 'line', className }: DividerProps) => {
    return (
        <div
            role="separator"
            className={cn('w-full', variant === 'block' ? 'h-1 bg-muted' : 'h-px bg-border', className)}
        />
    );
};
