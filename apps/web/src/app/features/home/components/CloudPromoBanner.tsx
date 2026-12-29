import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { CollapsePresence, PromoBanner } from '@chatic/design-system-patterns-mobile';
import { IconMyCloud } from '@chatic/design-system-assets/icons';

import { useCloudPromo } from '../hooks/useCloudPromo';

interface CloudPromoBannerProps {
    hasOwnedCloud: boolean;
    visible?: boolean;
    ready?: boolean;
    onAddCloud?: () => void;
    className?: string;
}

export const CloudPromoBanner = ({
    hasOwnedCloud,
    visible = true,
    ready = true,
    onAddCloud,
    className,
}: CloudPromoBannerProps) => {
    const { t } = useTranslation();
    const { isVisible, dismiss } = useCloudPromo({ hasOwnedCloud });

    return (
        <CollapsePresence show={visible && isVisible} ready={ready}>
            <div className={cn('px-4', className)}>
                <PromoBanner
                    icon={<IconMyCloud />}
                    title={t('cloudPromo.title')}
                    actionLabel={onAddCloud ? t('cloudPromo.action') : undefined}
                    onAction={onAddCloud}
                    onDismiss={dismiss}
                    dismissLabel={t('cloudPromo.dismiss')}
                />
            </div>
        </CollapsePresence>
    );
};
