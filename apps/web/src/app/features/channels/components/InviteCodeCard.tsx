import { Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';

interface InviteCodeCardProps {
    code: string;
    label?: string;
}

export const InviteCodeCard = ({ code, label }: InviteCodeCardProps) => {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const displayLabel = label || t('inviteCode.label');

    const handleCopy = async () => {
        if (!(await runtime.links.copyText(code).catch(() => false))) return;
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="rounded-xl bg-muted p-4">
            <p className="mb-2 text-tiny leading-4 font-medium text-muted-foreground">{displayLabel}</p>
            <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-heading leading-7 font-bold tracking-widest text-foreground">
                    {code}
                </span>
                <button
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-footnote leading-5 font-medium text-foreground transition-all active:scale-95"
                >
                    {copied ? (
                        <>
                            <Check size={14} className="text-primary" />
                            {t('inviteCode.copied')}
                        </>
                    ) : (
                        <>
                            <Copy size={14} />
                            {t('inviteCode.copy')}
                        </>
                    )}
                </button>
            </div>
        </div>
    );
};
