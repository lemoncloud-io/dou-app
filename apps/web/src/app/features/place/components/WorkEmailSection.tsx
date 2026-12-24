import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import {
    CollapsePresence,
    ListRow,
    MenuCard,
    MOTION_DURATION_MS,
    prefersReducedMotion,
} from '@chatic/design-system-patterns-mobile';
import { IconPlus } from '@chatic/design-system-assets/icons';

import { InlineAction } from '../../../ui';
import { CopyEmailRow } from '../../../ui/components/CopyEmailRow';

let lastShown: { key: string; email: string } | null = null;

const useEmailAfterTransition = (email: string, ready: boolean): string => {
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const { userId } = runtime.session.useSessionIdentity();
    const key = `${selectedCloudId ?? ''}@${userId ?? ''}`;
    const [shown, setShown] = useState(lastShown);
    const shownEmail = shown?.key === key ? shown.email : null;

    // ratchet-allow useEffect -- holds the old row until the page transition is over, on a timer it clears
    useEffect(() => {
        if (!ready) return;
        const show = () => {
            lastShown = { key, email };
            setShown(lastShown);
        };
        if (shownEmail === email) return;
        if (shownEmail === null || prefersReducedMotion()) {
            show();
            return;
        }
        const timer = setTimeout(show, MOTION_DURATION_MS.slow);
        return () => clearTimeout(timer);
    }, [email, ready, key, shownEmail]);

    return shownEmail ?? email;
};

export const WorkEmailSection = ({ onRegister }: { onRegister: () => void }) => {
    const { t } = useTranslation();
    const { status, email, retry } = runtime.data.useMyWorkEmail();
    const ready = status === 'ready';
    const shown = useEmailAfterTransition(email, ready);

    if (status === 'unavailable') return null;

    return (
        <MenuCard title={t('workEmail.sectionContact')}>
            {status === 'error' ? (
                <div role="alert" className="flex min-h-[68px] items-center justify-between gap-3 px-4 py-3">
                    <span className="text-[14px] leading-[1.4] text-description">{t('workEmail.loadError')}</span>
                    <InlineAction label={t('workEmail.retry')} onClick={retry} enabled />
                </div>
            ) : ready ? (
                <>
                    <CollapsePresence show={!shown}>
                        <ListRow
                            className="min-h-[68px]"
                            leading={
                                <span className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground">
                                    <IconPlus aria-hidden className="size-5" />
                                </span>
                            }
                            title={t('workEmail.register')}
                            subtitle={t('workEmail.audience')}
                            wrapSubtitle
                            onClick={onRegister}
                        />
                    </CollapsePresence>
                    <CollapsePresence show={!!shown}>
                        <CopyEmailRow label={t('workEmail.label')} email={shown} hint={t('workEmail.audience')} />
                    </CollapsePresence>
                </>
            ) : (
                <div role="status" aria-label={t('workEmail.loading')} className="min-h-[68px]" />
            )}
        </MenuCard>
    );
};
