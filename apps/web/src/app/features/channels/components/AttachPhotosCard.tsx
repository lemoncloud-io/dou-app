import { cn } from '@chatic/design-system-primitives';

export interface AttachPhotosCardProps {
    title: string;
    hint: string;
    action?: { label: string; run: () => void };
    className?: string;
}

export const AttachPhotosCard = ({ title, hint, action, className }: AttachPhotosCardProps) => (
    <div
        role="note"
        data-testid="attach-photos-card"
        className={cn(
            'mx-4 flex min-h-[68px] shrink-0 items-center gap-3 rounded-tile bg-muted px-3.5 py-3',
            className
        )}
    >
        <div className="min-w-0 flex-1">
            <p className="text-callout font-semibold text-foreground">{title}</p>
            <p className="text-caption text-label">{hint}</p>
        </div>
        {action && (
            <button
                type="button"
                onClick={action.run}
                className="min-h-11 shrink-0 px-1 text-callout font-semibold text-point-blue"
            >
                {action.label}
            </button>
        )}
    </div>
);
