import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconButton } from '@chatic/design-system-components-mobile';
import { Popover, PopoverContent, PopoverTrigger } from '@chatic/design-system-primitives/components/ui/popover';
import { IconInfo } from '@chatic/design-system-assets/icons';

import { CLOUD_KINDS, type CloudKind } from './cloudKinds';

const KindTooltip = ({ kind, trigger }: { kind: CloudKind; trigger: ReactElement }) => {
    const { t } = useTranslation();

    return (
        <Popover>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
            <PopoverContent
                data-testid="cloud-kind-tooltip"
                className="max-w-[280px] break-keep border-0 bg-foreground text-caption leading-[1.45] text-background"
                sideOffset={4}
                collisionPadding={16}
            >
                {t(CLOUD_KINDS[kind].infoKey)}
            </PopoverContent>
        </Popover>
    );
};

const useInfoLabel = (kind: CloudKind): string => {
    const { t } = useTranslation();
    return t('guestCloud.kind.infoAbout', { kind: t(CLOUD_KINDS[kind].labelKey) });
};

export const CloudKindTag = ({ kind, className }: { kind: CloudKind; className?: string }) => {
    const { t } = useTranslation();
    const label = useInfoLabel(kind);

    return (
        <KindTooltip
            kind={kind}
            trigger={
                <button
                    type="button"
                    aria-label={label}
                    data-testid={`cloud-kind-tag-${kind}`}
                    onClick={event => event.stopPropagation()}
                    className={cn(
                        'inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-[6px] py-[3px] pl-2 pr-1 text-tiny font-medium leading-4',
                        CLOUD_KINDS[kind].tagClass,
                        className
                    )}
                >
                    {t(CLOUD_KINDS[kind].labelKey)}
                    <IconInfo aria-hidden className="size-[13px]" />
                </button>
            }
        />
    );
};

export const CloudKindInfo = ({ kind }: { kind: CloudKind }) => {
    const label = useInfoLabel(kind);

    return (
        <KindTooltip
            kind={kind}
            trigger={
                <IconButton
                    label={label}
                    size={28}
                    data-testid={`cloud-kind-info-${kind}`}
                    onClick={event => event.stopPropagation()}
                    className="text-muted-foreground"
                    icon={<IconInfo aria-hidden className="size-[15px]" />}
                />
            }
        />
    );
};
