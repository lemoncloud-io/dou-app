import { Info } from 'lucide-react';
import { useId, useState } from 'react';

import { IconButton } from '@chatic/design-system-components-mobile';

interface PairingInfoTipProps {
    label: string;
    buttonLabel: string;
    tip: string;
    testId?: string;
}

export const PairingInfoTip = ({ label, buttonLabel, tip, testId }: PairingInfoTipProps) => {
    const [open, setOpen] = useState(false);
    const tipId = useId();

    return (
        <div className="flex flex-col gap-2" data-testid={testId}>
            <div className="flex items-center gap-1">
                <span className="text-caption text-muted-foreground">{label}</span>
                <IconButton
                    icon={<Info size={16} aria-hidden />}
                    label={buttonLabel}
                    size={28}
                    aria-expanded={open}
                    aria-describedby={open ? tipId : undefined}
                    onClick={() => setOpen(value => !value)}
                />
            </div>
            {open && (
                <p
                    id={tipId}
                    role="tooltip"
                    className="rounded-xl bg-foreground px-3.5 py-3 text-caption leading-[1.5] text-background"
                >
                    {tip}
                </p>
            )}
        </div>
    );
};
