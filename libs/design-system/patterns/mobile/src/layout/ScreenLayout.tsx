import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';
import { useToastLift } from '@chatic/design-system-primitives/components/ui/toaster';

import { useBoxSize } from '../media/useBoxSize';

const FOOTER_BOTTOM_CLEARANCE = 'max(var(--safe-bottom, 0px), var(--keyboard-height, 0px))';

export interface ScreenLayoutProps {
    header?: React.ReactNode;
    footer?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}

export const ScreenLayout = ({ header, footer, children, className }: ScreenLayoutProps) => {
    const [footerRef, footerBox] = useBoxSize<HTMLDivElement>();
    useToastLift(footer && footerBox.height > 0 ? footerBox.height : null);

    return (
        <div
            className={cn(
                'mx-auto flex h-full w-full max-w-[var(--app-width,40rem)] flex-col bg-background',
                className
            )}
        >
            {header && <div className="shrink-0">{header}</div>}
            <div data-testid="screen-layout-scroll-area" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {children}
                {!footer && <div aria-hidden className="pb-safe-bottom" />}
            </div>
            {footer && (
                <div className="flex shrink-0 flex-col">
                    <div ref={footerRef} className="flex flex-col">
                        {footer}
                    </div>
                    <div
                        data-testid="screen-layout-footer-inset"
                        aria-hidden
                        className="shrink-0 touch-none bg-background"
                        style={{ height: FOOTER_BOTTOM_CLEARANCE }}
                        onTouchMove={e => e.preventDefault()}
                    />
                </div>
            )}
        </div>
    );
};
