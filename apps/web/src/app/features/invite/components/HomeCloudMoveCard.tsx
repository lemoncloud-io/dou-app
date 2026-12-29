import { useTranslation } from 'react-i18next';

import { Button, IconButton } from '@chatic/design-system-components-mobile';
import { IconClose } from '@chatic/design-system-assets/icons';
import { cn } from '@chatic/design-system-primitives';
import { CollapsePresence } from '@chatic/design-system-patterns-mobile';
import type { DomainCloud } from '@chatic/runtime-react';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

interface HomeCloudMoveCardProps {
    cloud: DomainCloud | null;
    ready?: boolean;
    className?: string;
}

export const HomeCloudMoveCard = ({ cloud, ready = true, className }: HomeCloudMoveCardProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const dismiss = useGuestCloudStore(state => state.dismissHomeCard);
    const cloudId = cloud?.id;

    return (
        <CollapsePresence show={!!cloudId} ready={ready}>
            <div className={cn('px-4', className)}>
                <section
                    data-testid="home-cloud-move-card"
                    className="relative flex flex-col gap-3 rounded-2xl border border-input-border bg-background p-4 shadow-sm"
                >
                    <IconButton
                        icon={<IconClose className="size-[18px]" />}
                        label={t('common.close')}
                        size={32}
                        onClick={dismiss}
                        className="absolute right-2 top-2 text-description"
                    />
                    <p className="break-keep pr-8 text-callout font-semibold leading-[1.4] text-foreground">
                        {t('guestCloud.card.title')}
                    </p>
                    <Button fullWidth onClick={() => cloudId && navigate(ROUTES.invite.moveCloud(cloudId))}>
                        {t('guestCloud.card.signIn')}
                    </Button>
                </section>
            </div>
        </CollapsePresence>
    );
};
