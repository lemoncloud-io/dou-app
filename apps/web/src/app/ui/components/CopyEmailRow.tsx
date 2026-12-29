import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { cn } from '@chatic/design-system-primitives';
import { IconCheck, IconCopy } from '@chatic/design-system-assets/icons';

import { haptics } from '../../bridge/haptics';

const COPIED_RESET_MS = 1600;

const swap = 'col-start-1 row-start-1 transition-opacity duration-fast ease-standard motion-reduce:transition-none';
const icon =
    'col-start-1 row-start-1 size-[18px] transition-[transform,opacity] duration-base ease-spring motion-reduce:transition-none';

interface CopyEmailRowProps {
    label: string;
    email: string;
    hint?: string;
}

export const CopyEmailRow = ({ label, email, hint }: CopyEmailRowProps) => {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    // ratchet-allow useEffect -- clears the copied timer on unmount
    useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

    const handleCopy = async () => {
        if (!(await runtime.links.copyText(email).catch(() => false))) return;
        haptics.play('success');
        setCopied(true);
        clearTimeout(timer.current ?? undefined);
        timer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    };

    return (
        <div className="flex min-h-[68px] items-center gap-3 px-4 py-3" data-testid="work-email-row">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-caption leading-[1.4] text-muted-foreground">{label}</span>
                <span className="select-text break-all text-body font-medium leading-[1.4] tracking-[-0.08px] text-foreground">
                    {email}
                </span>
                <span className="grid text-caption leading-[1.4]">
                    <span className={cn(swap, 'text-muted-foreground', copied && 'opacity-0')} aria-hidden={copied}>
                        {hint ?? '\u00A0'}
                    </span>
                    <span
                        className={cn(swap, 'font-medium text-main-accent', !copied && 'opacity-0')}
                        aria-hidden="true"
                    >
                        {t('workEmail.copied')}
                    </span>
                </span>
            </div>
            <button
                type="button"
                onClick={handleCopy}
                aria-label={t('workEmail.copy')}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-foreground transition-transform duration-fast ease-standard active:scale-95 motion-reduce:transition-none"
            >
                <IconCopy aria-hidden className={cn(icon, copied && 'scale-50 opacity-0')} />
                <IconCheck
                    aria-hidden
                    strokeWidth={2.5}
                    className={cn(icon, 'text-main-accent', !copied && 'scale-50 opacity-0')}
                />
            </button>
            <span role="status" className="sr-only">
                {copied ? t('workEmail.copied') : ''}
            </span>
        </div>
    );
};
