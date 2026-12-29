import { cn } from '@chatic/design-system-primitives';

export interface GroupLabelProps {
    label: string;
    className?: string;
}

export const GroupLabel = ({ label, className }: GroupLabelProps) => {
    return <p className={cn('px-4 py-2 text-footnote leading-[18px] text-muted-foreground', className)}>{label}</p>;
};
