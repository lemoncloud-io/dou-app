import { cn } from '@chatic/design-system-primitives';

export interface DateDividerProps {
    label: string;
    className?: string;
}

export const DateDivider = ({ label, className }: DateDividerProps) => {
    return (
        <div className={cn('flex w-full items-center justify-center py-2', className)}>
            <span className="text-caption leading-4 tracking-[-0.065px] text-muted-foreground">{label}</span>
        </div>
    );
};
