import type { ReactNode } from 'react';

import { BottomSheet } from '@chatic/design-system-patterns-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';

interface ShareSheetFrameProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    subtitle?: ReactNode;
    trailing?: ReactNode;
    closeLabel: string;
    closeDisabled?: boolean;
    footer?: ReactNode;
    children: ReactNode;
}

export const ShareSheetFrame = ({
    open,
    onOpenChange,
    title,
    subtitle,
    trailing,
    closeLabel,
    closeDisabled = false,
    footer,
    children,
}: ShareSheetFrameProps) => (
    <BottomSheet
        open={open}
        onOpenChange={next => {
            if (!next && closeDisabled) return;
            onOpenChange(next);
        }}
        title={title}
        hideHeader
        showHandle
        disableDragToDismiss={closeDisabled}
        footer={footer}
        className="h-[calc(100dvh-48px)] max-h-[calc(100dvh-48px-var(--keyboard-height,0px))] rounded-t-[24px]"
    >
        <div className="flex min-h-full flex-col">
            <div className="sticky top-0 z-10 flex shrink-0 items-center gap-3 bg-surface px-4 pb-2 pt-5">
                <div className="flex min-w-0 flex-1 flex-col">
                    <p aria-hidden className="truncate text-[17px] font-semibold leading-6 text-foreground">
                        {title}
                    </p>
                    {subtitle && <div className="truncate text-[13px] leading-5 text-description">{subtitle}</div>}
                </div>
                {trailing}
                <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    disabled={closeDisabled}
                    aria-label={closeLabel}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground disabled:opacity-50"
                >
                    <IconClose className="size-[18px]" />
                </button>
            </div>
            {children}
        </div>
    </BottomSheet>
);
