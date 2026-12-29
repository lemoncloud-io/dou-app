import type { ReactNode } from 'react';

export const InviteGlassSurface = ({ children }: { children: ReactNode }) => (
    <div className="relative mx-auto flex h-full w-full max-w-app flex-col overflow-hidden bg-muted dark:bg-background">
        <div
            aria-hidden
            className="pointer-events-none absolute inset-0 z-0"
            style={{
                background:
                    'radial-gradient(115% 72% at 50% 64%, hsl(var(--primary) / 0.60) 0%, hsl(var(--primary) / 0.20) 46%, hsl(var(--primary) / 0) 74%), radial-gradient(78% 52% at 80% 106%, hsl(var(--primary) / 0.55) 0%, hsl(var(--primary) / 0) 58%), radial-gradient(68% 44% at 10% 4%, hsl(var(--primary) / 0.16) 0%, hsl(var(--primary) / 0) 60%)',
            }}
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 bg-card/10 dark:bg-background/25" />
        {children}
    </div>
);
