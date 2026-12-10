import type { ReactNode } from 'react';

import { cn } from '@chatic/design-system-primitives';

export type AgentTone = 'ok' | 'warn' | 'bad';

const TONE_CLASS: Record<AgentTone, string> = {
    ok: 'border-border',
    warn: 'border-amber-500/50',
    bad: 'border-destructive/50',
};

interface AgentStatusLineProps {
    tone: AgentTone;
    title: string;
    what?: string;
    action?: ReactNode;
}

export const AgentStatusLine = ({ tone, title, what, action }: AgentStatusLineProps) => (
    <div role="status" className={cn('flex items-center gap-4 rounded-lg border px-4 py-3', TONE_CLASS[tone])}>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <strong className="font-medium text-foreground">{title}</strong>
            {what && <span className="text-caption text-muted-foreground">{what}</span>}
        </div>
        {action}
    </div>
);
