import type { ReactNode } from 'react';

import { IconSpinner } from '@chatic/design-system-assets/icons';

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
    <div className="flex flex-col gap-3 border-t border-input-border/40 bg-surface px-4 pb-3 pt-3">
        {attachments && <div className="flex max-h-[30vh] flex-col gap-2 overflow-y-auto">{attachments}</div>}
        <textarea
            value={value}
            onChange={event => onChange(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            rows={1}
            disabled={isSending}
            className="w-full resize-none rounded-2xl bg-secondary px-4 py-3 text-[15px] text-foreground placeholder:text-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
        />
        <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            aria-busy={isSending}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-[16px] font-semibold text-primary-foreground disabled:opacity-40"
        >
            {isSending && <IconSpinner className="size-5 animate-spin" />}
            {sendLabel}
        </button>
    </div>
);
