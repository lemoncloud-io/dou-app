import type { ReactNode } from 'react';

import { IconSpinner } from '@chatic/design-system-assets/icons';
import { Button } from '@chatic/design-system-components-mobile';

interface ShareSheetFooterProps {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    sendLabel: string;
    canSend: boolean;
    isSending: boolean;
    onSend: () => void;
    attachments?: ReactNode;
}

export const ShareSheetFooter = ({
    value,
    onChange,
    placeholder,
    sendLabel,
    canSend,
    isSending,
    onSend,
    attachments,
}: ShareSheetFooterProps) => (
    <div className="flex flex-col gap-3 border-t border-border/40 bg-background px-4 pb-3 pt-3">
        {attachments && <div className="flex max-h-[30vh] flex-col gap-2 overflow-y-auto">{attachments}</div>}
        <textarea
            value={value}
            onChange={event => onChange(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            rows={1}
            disabled={isSending}
            className="w-full resize-none rounded-2xl bg-muted px-4 py-3 text-callout text-foreground placeholder:text-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
        />
        <Button
            size="lg"
            fullWidth
            onClick={onSend}
            disabled={!canSend}
            aria-busy={isSending}
            icon={isSending && <IconSpinner className="size-5 animate-spin" />}
        >
            {sendLabel}
        </Button>
    </div>
);
