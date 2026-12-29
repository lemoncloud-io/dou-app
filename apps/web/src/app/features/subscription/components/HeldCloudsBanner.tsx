import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { CollapsePresence } from '@chatic/design-system-patterns-mobile';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { useClouds } from '../../../hooks/useCloudCatalog';
import { ROUTES } from '../../../routes/paths';
import { findHeldClouds } from '../lib';

export const HeldCloudsBanner = () => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { data } = useClouds({ limit: -1 });
    const held = findHeldClouds(data?.list ?? []);

    return (
        <CollapsePresence show={held.length > 0} ready={data !== undefined}>
            <div className="flex flex-col gap-2 rounded-2xl border border-warning bg-warning/10 px-4 py-3">
                <div className="flex items-center gap-2">
                    <AlertTriangle size={18} className="shrink-0 text-foreground" />
                    <span className="text-callout font-semibold text-foreground">
                        {t('mypage.subscription.list.heldTitle', { count: held.length })}
                    </span>
                </div>
                <p className="text-caption leading-[1.5] text-muted-foreground">
                    {t('mypage.subscription.list.heldDescription')}
                </p>
                <button
                    type="button"
                    onClick={() => navigate(ROUTES.mypage.cloud.manage)}
                    className="mt-1 self-start text-caption font-semibold text-foreground underline underline-offset-2"
                >
                    {t('mypage.subscription.excess.manage')}
                </button>
            </div>
        </CollapsePresence>
    );
};
