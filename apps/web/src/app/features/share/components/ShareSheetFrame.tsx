import type { ReactNode } from 'react';

import { BottomSheet } from '@chatic/design-system-patterns-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';
import { IconButton } from '@chatic/design-system-components-mobile';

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
        className="h-[calc(100dvh-48px)] max-h-[calc(100dvh-48px-var(--keyboard-height,0px))] rounded-t-3xl"
    >
        <div className="flex min-h-full flex-col">
            <div className="sticky top-0 z-10 flex shrink-0 items-center gap-3 bg-background px-4 pb-2 pt-5">
                <div className="flex min-w-0 flex-1 flex-col">
                    <p aria-hidden className="truncate text-heading font-semibold leading-6 text-foreground">
                        {title}
                    </p>
                    {subtitle && (
                        <div className="truncate text-caption leading-5 text-muted-foreground">{subtitle}</div>
                    )}
                </div>
                {trailing}
                <IconButton
                    onClick={() => onOpenChange(false)}
                    disabled={closeDisabled}
                    label={closeLabel}
                    icon={<IconClose className="size-[18px]" />}
                    size={32}
                    className="bg-muted"
                />
            </div>
            {children}
        </div>
    </BottomSheet>
);
