import { Info } from 'lucide-react';

import { cn } from '@chatic/design-system-primitives';
import { Popover, PopoverContent, PopoverTrigger } from '@chatic/design-system-primitives/components/ui/popover';

interface InfoHintProps {
    label: string;
    text: string;
    className?: string;
}

export const InfoHint = ({ label, text, className }: InfoHintProps) => (
    <Popover>
        <PopoverTrigger asChild>
            <button
                type="button"
                aria-label={label}
                onClick={event => event.stopPropagation()}
                className={cn(
                    'inline-flex size-6 shrink-0 items-center justify-center text-muted-foreground',
                    className
                )}
            >
                <Info size={14} strokeWidth={2} />
            </button>
        </PopoverTrigger>
        <PopoverContent className="max-w-[260px] break-keep text-caption leading-[1.45]" sideOffset={4}>
            {text}
        </PopoverContent>
    </Popover>
);
