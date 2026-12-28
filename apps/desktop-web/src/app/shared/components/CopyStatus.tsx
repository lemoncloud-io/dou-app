import { Check, Copy } from 'lucide-react';

import { cn } from '@chatic/design-system-primitives';

export const COPIED_RESET_MS = 1600;

const icon = 'col-start-1 row-start-1 transition-[transform,opacity] duration-base ease-spring';
const text = 'col-start-1 row-start-1 transition-opacity duration-fast ease-standard';

export const CopyStatusIcon = ({ copied }: { copied: boolean }) => (
    <span aria-hidden className="grid shrink-0 place-items-center">
        <Copy size={14} className={cn(icon, 'text-muted-foreground', copied && 'scale-50 opacity-0')} />
        <Check size={14} className={cn(icon, 'text-primary-ink', !copied && 'scale-50 opacity-0')} />
    </span>
);

export const CopyStatusText = ({ copied, idle, done }: { copied: boolean; idle: string; done: string }) => (
    <span className="grid">
        <span aria-hidden={copied} className={cn(text, copied && 'opacity-0')}>
            {idle}
        </span>
        <span aria-hidden={!copied} className={cn(text, 'text-primary-ink', !copied && 'opacity-0')}>
            {done}
        </span>
    </span>
);
