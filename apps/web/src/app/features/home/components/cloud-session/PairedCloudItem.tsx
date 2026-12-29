import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { CloudAvatar } from '@chatic/design-system-components-mobile';
import { IconCheckCircleSolid } from '@chatic/design-system-assets/icons';

import { SELECTED_HIGHLIGHT } from './shared';

interface PairedCloudItemProps {
    cloudId: string;
    name?: string;
    isSelected: boolean;
    isDisabled: boolean;
    onSelectCloud: (cloudId: string) => void;
    hideLabel?: boolean;
}

export const PairedCloudItem = ({
    cloudId,
    name,
    isSelected,
    isDisabled,
    onSelectCloud,
    hideLabel,
}: PairedCloudItemProps) => {
    const { t } = useTranslation();
    const displayName = name?.trim() || t('pairing.cloud.unnamed', { id: cloudId.slice(-6) });
    const disabled = isDisabled || isSelected;

    return (
        <button
            onClick={() => !disabled && onSelectCloud(cloudId)}
            disabled={disabled}
            data-testid={`paired-cloud-${cloudId}`}
            className={cn(
                'flex w-full items-center gap-3 rounded-xl px-2 py-2 transition-colors',
                isSelected && SELECTED_HIGHLIGHT,
                disabled && !isSelected && 'cursor-not-allowed opacity-60'
            )}
        >
            <CloudAvatar name={displayName} size="lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                <span className="truncate text-callout font-medium leading-[1.19] tracking-[-0.02em] text-foreground">
                    {displayName}
                </span>
                {!hideLabel && (
                    <span className="truncate text-footnote leading-[1.19] tracking-[-0.01em] text-muted-foreground">
                        {t('pairing.cloud.pairedLabel')}
                    </span>
                )}
            </div>
            {isSelected && <IconCheckCircleSolid size={28} className="shrink-0 text-primary" />}
        </button>
    );
};
