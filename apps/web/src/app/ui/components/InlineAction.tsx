import { cn } from '@chatic/design-system-primitives';

export interface InlineActionProps {
    label: string;
    onClick: () => void;
    enabled: boolean;
    accent?: boolean;
}

export const InlineAction = ({ label, onClick, enabled, accent = false }: InlineActionProps) => (
    <button
        type="button"
        onClick={onClick}
        disabled={!enabled}
        className={cn(
            'whitespace-nowrap text-footnote font-medium underline',
            !enabled ? 'text-placeholder' : accent ? 'text-point-blue' : 'text-foreground'
        )}
    >
        {label}
    </button>
);
