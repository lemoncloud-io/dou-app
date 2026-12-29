import { cn } from '@chatic/design-system-primitives';

import { IconLock } from '@chatic/design-system-assets/icons';

export interface ComposerLockButtonProps {
    onClick: () => void;
    label?: string;
    className?: string;
}

export const ComposerLockButton = ({ onClick, label = 'Unlock input', className }: ComposerLockButtonProps) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full border border-muted bg-muted',
            className
        )}
    >
        <IconLock className="size-[16px] text-brand" strokeWidth={2.5} />
    </button>
);
